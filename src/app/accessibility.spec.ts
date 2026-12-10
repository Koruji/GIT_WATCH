import { Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, provideFakeSupabase } from '../testing/fake-supabase';
import {
  REPO_ROWS,
  TEST_USER,
  flushAsync,
  makeEventRow,
  stubMatchMedia,
} from '../testing/fixtures';
import { DEFAULT_SETTINGS, User } from './core/models/user.model';
import { AuthService } from './core/services/auth.service';
import { GatewayService } from './core/services/gateway.service';
import { SettingsService } from './core/services/settings.service';
import { Dashboard } from './features/dashboard/dashboard';
import { Members } from './features/members/members';
import { InvitationBanner } from './layout/invitation-banner/invitation-banner';
import { Login } from './features/auth/login/login';
import { Signup } from './features/auth/signup/signup';
import { Landing } from './features/public/landing/landing';
import { NotFound } from './features/public/not-found/not-found';
import { Pricing } from './features/public/pricing/pricing';
import { Profile } from './features/profile/profile';
import { Repositories } from './features/repositories/repositories';
import { Settings } from './features/settings/settings';
import { ToastHost } from './shared/ui/toast-host/toast-host';

/**
 * Contrôle d'accessibilité automatisé (axe-core, règles WCAG 2.x A/AA) de chaque page.
 * Limite connue : jsdom ne calcule pas les couleurs rendues, donc la règle « color-contrast »
 * est désactivée ici ; les contrastes des couleurs du thème ont été vérifiés par calcul (voir README).
 */
const RULES = { 'color-contrast': { enabled: false }, region: { enabled: false } };

async function audit(root: HTMLElement): Promise<string[]> {
  document.body.appendChild(root);
  try {
    const results = await axe.run(root, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
      },
      rules: RULES,
    });
    return results.violations.map(
      (v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.html.slice(0, 80)).join(' | ')}`,
    );
  } finally {
    root.remove();
  }
}

describe('Accessibilité (axe-core)', () => {
  let fake: FakeSupabase;
  const user = signal<User | null>(TEST_USER);
  const authMock = {
    user,
    profileError: signal<string | null>(null),
    initials: () => 'AL',
    githubHookToken: () => null,
    isAuthenticated: () => true,
  };

  beforeEach(() => {
    stubMatchMedia(false);
    fake = new FakeSupabase();
    fake.respond('events', {
      data: [makeEventRow('e1'), makeEventRow('e2', { status: 'failed', analyses: null })],
    });
    fake.respond('repositories', { data: REPO_ROWS });
    fake.respond('event_reads', { data: [] });
    fake.respond('rpc.list_workspace_members', {
      data: [
        { user_id: 'u1', display_name: 'Ada', email: 'ada@example.com', role: 'owner' },
        { user_id: 'u2', display_name: 'Bob', email: 'bob@example.com', role: 'member' },
      ],
    });
    fake.respond('tenant_invitations', { data: [{ id: 'i1', email: 'eve@example.com' }] });
    fake.respond('rpc.my_invitations', {
      data: [{ id: 'i2', tenant_id: 't2', tenant_name: 'Autre', invited_by_name: 'Bob' }],
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideFakeSupabase(fake),
        { provide: AuthService, useValue: authMock },
        {
          provide: SettingsService,
          useValue: {
            settings: signal({ ...DEFAULT_SETTINGS }),
            saveError: signal(null),
            update: vi.fn(),
            reset: vi.fn(),
          },
        },
        { provide: GatewayService, useValue: {} },
      ],
    });
  });

  const pages: [string, Type<unknown>][] = [
    ['Accueil', Landing],
    ['Tarifs', Pricing],
    ['Connexion', Login],
    ['Inscription', Signup],
    ['Page introuvable', NotFound],
    ['Profil', Profile],
    ['Réglages', Settings],
    ['Dépôts', Repositories],
    ['Membres', Members],
    ["Bandeau d'invitation", InvitationBanner],
  ];

  it.each(pages)('%s : aucune violation', async (_name, component) => {
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    await flushAsync();
    fixture.detectChanges();
    expect(await audit(fixture.nativeElement as HTMLElement)).toEqual([]);
  });

  it('Dashboard (liste + détail ouverts) : aucune violation', async () => {
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    await flushAsync();
    fixture.detectChanges();
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'button.row',
    );
    rows[0].click();
    await flushAsync();
    fixture.detectChanges();
    expect(await audit(fixture.nativeElement as HTMLElement)).toEqual([]);
  });

  it("témoin : l'audit détecte bien un champ sans étiquette et un bouton sans nom", async () => {
    const bad = document.createElement('div');
    bad.append(document.createElement('input'), document.createElement('button'));
    const violations = await audit(bad);
    expect(violations.join('\n')).toMatch(/label|button-name/);
  });

  it('Notifications (toasts) : aucune violation', async () => {
    const { ToastService } = await import('./core/services/toast.service');
    TestBed.inject(ToastService).error('Échec.');
    const fixture = TestBed.createComponent(ToastHost);
    fixture.detectChanges();
    expect(await audit(fixture.nativeElement as HTMLElement)).toEqual([]);
  });
});
