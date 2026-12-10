import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, provideFakeSupabase } from '../../../testing/fake-supabase';
import { TEST_USER, stubMatchMedia } from '../../../testing/fixtures';
import { DEFAULT_SETTINGS, User } from '../models/user.model';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import { ToastService } from './toast.service';

describe('SettingsService', () => {
  let fake: FakeSupabase;
  const user = signal<User | null>(null);

  const create = (): SettingsService => TestBed.inject(SettingsService);
  const flush = async (): Promise<void> => {
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
  };

  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
    stubMatchMedia(false);
    user.set(null);
    fake = new FakeSupabase();
    TestBed.configureTestingModule({
      providers: [provideFakeSupabase(fake), { provide: AuthService, useValue: { user } }],
    });
  });

  it('démarre avec les réglages par défaut et applique le thème clair', () => {
    const service = create();
    expect(service.settings()).toEqual(DEFAULT_SETTINGS);
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.dataset['density']).toBe('comfortable');
  });

  it('suit la préférence système quand le thème est « system »', () => {
    stubMatchMedia(true);
    create();
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('relit le cache local et ignore un cache corrompu', () => {
    localStorage.setItem('gitwatch.settings', JSON.stringify({ density: 'compact' }));
    expect(create().settings().density).toBe('compact');

    TestBed.resetTestingModule();
    localStorage.setItem('gitwatch.settings', '{pas du json');
    TestBed.configureTestingModule({
      providers: [provideFakeSupabase(fake), { provide: AuthService, useValue: { user } }],
    });
    expect(create().settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('update() applique, persiste en local et reste silencieux hors connexion', async () => {
    const service = create();
    service.update({ theme: 'dark', density: 'compact' });
    await flush();
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(JSON.parse(localStorage.getItem('gitwatch.settings') ?? '{}')).toMatchObject({
      theme: 'dark',
    });
    expect(fake.callsTo('user_settings')).toHaveLength(0);
  });

  it('garde lang="fr" même si la préférence est « en » (interface non traduite)', async () => {
    const service = create();
    service.update({ language: 'en' });
    await flush();
    expect(document.documentElement.lang).toBe('fr');
  });

  it('écrit les réglages en base (colonnes snake_case) une fois connecté', async () => {
    user.set(TEST_USER);
    const service = create();
    await flush();
    service.update({ notifyMinUrgency: 'critical', emailNotifications: false });
    await flush();

    const upsert = fake.callsTo('user_settings', 'upsert').at(-1);
    expect(upsert?.payload).toMatchObject({
      user_id: 'u1',
      notify_min_urgency: 'critical',
      email_notifications: false,
    });
    expect(service.saveError()).toBeNull();
  });

  it("expose une erreur quand l'écriture en base échoue, puis l'efface au succès", async () => {
    user.set(TEST_USER);
    const service = create();
    await flush();
    fake.respond('user_settings.upsert', { error: { message: 'boom' } });
    service.update({ theme: 'dark' });
    await flush();
    expect(service.saveError()).toMatch(/pas pu être enregistrés/);

    fake.respond('user_settings.upsert', { error: null });
    service.update({ theme: 'light' });
    await flush();
    expect(service.saveError()).toBeNull();
  });

  it('remplace le cache local par les réglages stockés en base à la connexion', async () => {
    fake.respond('user_settings', {
      data: {
        theme: 'dark',
        density: 'compact',
        language: 'fr',
        email_notifications: false,
        notify_min_urgency: 'medium',
        auto_refresh_seconds: 60,
        unread_only_by_default: true,
      },
    });
    const service = create();
    user.set(TEST_USER);
    await flush();
    expect(service.settings()).toMatchObject({
      theme: 'dark',
      notifyMinUrgency: 'medium',
      unreadOnlyByDefault: true,
    });
  });

  it("prévient l'utilisateur si les réglages ne peuvent pas être lus", async () => {
    fake.respond('user_settings', { error: { message: 'down' } });
    create();
    const toast = TestBed.inject(ToastService);
    const spy = vi.spyOn(toast, 'error');
    user.set(TEST_USER);
    await flush();
    expect(spy).toHaveBeenCalledWith(expect.stringMatching(/n'ont pas pu être chargés/));
  });

  it('affiche une popup de confirmation après une modification enregistrée', async () => {
    user.set(TEST_USER);
    const service = create();
    await flush();
    service.update({ theme: 'dark' });
    await flush();
    expect(TestBed.inject(ToastService).toasts().at(-1)).toMatchObject({
      kind: 'success',
      message: expect.stringContaining('prise en compte'),
    });
  });

  it("affiche une popup d'erreur quand l'enregistrement échoue", async () => {
    user.set(TEST_USER);
    const service = create();
    await flush();
    fake.respond('user_settings.upsert', { error: { message: 'x' } });
    service.update({ theme: 'dark' });
    await flush();
    expect(TestBed.inject(ToastService).toasts().at(-1)?.kind).toBe('error');
  });

  it('reset() restaure les valeurs par défaut', async () => {
    const service = create();
    service.update({ density: 'compact' });
    service.reset();
    await flush();
    expect(service.settings()).toEqual(DEFAULT_SETTINGS);
  });
});
