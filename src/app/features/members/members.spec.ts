import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, provideFakeSupabase } from '../../../testing/fake-supabase';
import { TEST_USER, flushAsync } from '../../../testing/fixtures';
import { User } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { Members } from './members';

describe('Members (parcours fonctionnel)', () => {
  let fake: FakeSupabase;
  let fixture: ComponentFixture<Members>;
  const user = signal<User | null>(TEST_USER);
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await flushAsync();
    fixture.detectChanges();
  };
  const mount = async (): Promise<void> => {
    fixture = TestBed.createComponent(Members);
    fixture.detectChanges();
    await settle();
  };
  const invite = async (email: string): Promise<void> => {
    const input = el().querySelector<HTMLInputElement>('#inviteEmail')!;
    input.value = email;
    input.dispatchEvent(new Event('input'));
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };

  beforeEach(() => {
    user.set(TEST_USER);
    fake = new FakeSupabase();
    fake.respond('rpc.list_workspace_members', {
      data: [
        { user_id: 'u1', display_name: 'Ada', email: 'ada@example.com', role: 'owner' },
        { user_id: 'u2', display_name: 'Bob', email: 'bob@example.com', role: 'member' },
      ],
    });
    fake.respond('tenant_invitations', { data: [{ id: 'i1', email: 'eve@example.com' }] });
    TestBed.configureTestingModule({
      providers: [provideFakeSupabase(fake), { provide: AuthService, useValue: { user } }],
    });
  });

  it('liste les membres et les invitations en attente ; seul un membre est retirable', async () => {
    await mount();
    expect(el().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el().textContent).toContain('eve@example.com');
    expect(el().querySelectorAll('tbody button')).toHaveLength(1);
  });

  it('est en lecture seule pour un membre', async () => {
    user.set({ ...TEST_USER, id: 'u2', role: 'member' });
    await mount();
    expect(el().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el().querySelector('form')).toBeNull();
    expect(el().querySelectorAll('button')).toHaveLength(0);
    expect(fake.callsTo('tenant_invitations')).toHaveLength(0);
  });

  it('invite une adresse normalisée', async () => {
    await mount();
    await invite('Zoe@Example.com');
    expect(fake.callsTo('tenant_invitations', 'insert')[0].payload).toEqual({
      tenant_id: 't1',
      email: 'zoe@example.com',
    });
    expect(el().textContent).toContain("Aucun e-mail n'est envoyé");
  });

  it('refuse une personne déjà membre ou déjà invitée', async () => {
    await mount();
    await invite('bob@example.com');
    expect(el().textContent).toContain('déjà membre');
    expect(fake.callsTo('tenant_invitations', 'insert')).toHaveLength(0);
    fake.respond('tenant_invitations.insert', { error: { code: '23505', message: 'dup' } });
    await invite('eve@example.com');
    expect(el().textContent).toContain('déjà invitée');
  });

  it('retire un membre après confirmation', async () => {
    await mount();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    el().querySelector<HTMLButtonElement>('tbody button')!.click();
    await settle();
    expect(fake.callsTo('rpc.remove_workspace_member')).toHaveLength(0);
    confirm.mockReturnValue(true);
    el().querySelector<HTMLButtonElement>('tbody button')!.click();
    await settle();
    expect(fake.callsTo('rpc.remove_workspace_member')[0].payload).toEqual({
      p_tenant_id: 't1',
      p_user_id: 'u2',
    });
    confirm.mockRestore();
  });

  it("signale l'échec d'une annulation", async () => {
    await mount();
    fake.respond('tenant_invitations.delete', { error: { message: 'x' } });
    const toast = vi.spyOn(TestBed.inject(ToastService), 'error');
    el().querySelector<HTMLButtonElement>('li button')!.click();
    await settle();
    expect(toast).toHaveBeenCalled();
  });
});
