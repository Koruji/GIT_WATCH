import { Component, ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withNavigationErrorHandler } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_USER, flushAsync } from '../../testing/fixtures';
import { GlobalErrorHandler } from '../core/errors/global-error-handler';
import { navigationErrorHandler } from '../core/errors/navigation-error-handler';
import { User } from '../core/models/user.model';
import { AuthService } from '../core/services/auth.service';
import { EventsService } from '../core/services/events.service';
import { ToastService } from '../core/services/toast.service';
import { routes } from '../app.routes';
import { ToastHost } from '../shared/ui/toast-host/toast-host';
import { Shell } from './shell/shell';

@Component({ templateUrl: '../../testing/dummy-page.html' })
class Dummy {}

describe('Shell (coque applicative)', () => {
  const user = signal<User | null>(TEST_USER);
  const profileError = signal<string | null>(null);
  const auth = {
    user,
    profileError,
    initials: () => 'AL',
    logout: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
  };

  const mount = async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'app', component: Shell, children: [{ path: '', component: Dummy }] },
          { path: '', component: Dummy },
        ]),
        { provide: AuthService, useValue: auth },
        { provide: EventsService, useValue: { stats: () => ({ unread: 3 }) } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app');
    return harness;
  };

  beforeEach(() => {
    profileError.set(null);
    auth.logout.mockClear();
    auth.refresh.mockClear();
  });

  it("affiche l'espace de travail, la navigation et le compteur de non lus accessible", async () => {
    const harness = await mount();
    const root = harness.fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Espace de test');
    expect(root.querySelector('nav[aria-label="Navigation principale"]')).not.toBeNull();
    expect(root.querySelector('.count')?.getAttribute('aria-label')).toBe('3 non lus');
  });

  it("propose un lien d'évitement qui déplace le focus sur le contenu", async () => {
    const harness = await mount();
    const root = harness.fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    const skip = root.querySelector<HTMLAnchorElement>('a.skip-link')!;
    expect(skip.textContent).toContain('Aller au contenu');
    skip.click();
    expect(document.activeElement).toBe(root.querySelector('main#contenu'));
    root.remove();
  });

  it('affiche une alerte avec « Réessayer » si le profil ne peut pas être lu', async () => {
    profileError.set('Impossible de charger votre profil et votre espace de travail.');
    const harness = await mount();
    harness.detectChanges();
    const root = harness.fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role=alert]')?.textContent).toContain(
      'Impossible de charger votre profil',
    );
    root.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    expect(auth.refresh).toHaveBeenCalled();
  });

  it("déconnecte puis revient à l'accueil", async () => {
    const harness = await mount();
    (harness.fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button.logout')!
      .click();
    await flushAsync();
    expect(auth.logout).toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/');
  });
});

describe('Routage et gestion globale des erreurs', () => {
  const authState = {
    ready: Promise.resolve(),
    isAuthenticated: signal(false),
    user: signal<User | null>(null),
    initials: () => '?',
  };

  beforeEach(() => {
    authState.isAuthenticated.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: AuthService, useValue: authState },
        { provide: EventsService, useValue: { stats: () => ({ unread: 0 }) } },
      ],
    });
  });

  it('affiche une page 404 explicite pour une URL inconnue', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/cette-page-nexiste-pas');
    const root = harness.routeNativeElement as HTMLElement;
    expect(root.textContent).toContain('Page introuvable');
    expect(root.querySelector('a[href="/"]')).not.toBeNull();
  });

  it('ne confond pas /app (ou /login) avec une URL inconnue', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app/settings');
    expect(TestBed.inject(Router).url).toContain('/login?returnUrl=%2Fapp%2Fsettings');
  });

  it('redirige un visiteur non connecté de /app vers /login', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/app');
    expect(TestBed.inject(Router).url).toContain('/login');
  });
});

describe('GlobalErrorHandler & toasts', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useClass: GlobalErrorHandler }],
    });
  });

  it('transforme une erreur non gérée en message visible', () => {
    TestBed.inject(ErrorHandler).handleError(new Error('boom'));
    expect(TestBed.inject(ToastService).toasts().at(-1)).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('erreur inattendue'),
    });
  });

  it('le ToastHost annonce les erreurs (role=alert) et permet de les fermer', () => {
    const toast = TestBed.inject(ToastService);
    toast.error("Échec de l'enregistrement.");
    toast.success('Enregistré.');
    const fixture = TestBed.createComponent(ToastHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.toast.error')?.getAttribute('role')).toBe('alert');
    expect(root.querySelector('.toast.success')?.getAttribute('role')).toBe('status');
    root.querySelector<HTMLButtonElement>('.toast.error button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.toast.error')).toBeNull();
  });
});

describe('Erreur de navigation', () => {
  it('prévient quand une page ne peut pas être chargée', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'casse', loadComponent: () => Promise.reject(new Error('ChunkLoadError')) }],
          withNavigationErrorHandler(navigationErrorHandler),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/casse').catch(() => undefined);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.message).toContain(
      'Impossible de charger cette page',
    );
  });
});
