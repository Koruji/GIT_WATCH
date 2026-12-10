import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../services/auth.service';
import { authGuard, guestGuard } from './auth.guard';

describe('guards', () => {
  const authenticated = signal(false);
  let resolveReady!: () => void;
  let router: Router;

  const run = (guard: typeof authGuard, url = '/app/settings') =>
    TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    ) as Promise<boolean | UrlTree>;

  beforeEach(() => {
    authenticated.set(false);
    const ready = new Promise<void>((resolve) => (resolveReady = resolve));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { ready, isAuthenticated: authenticated } },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('authGuard attend la restauration de la session avant de décider', async () => {
    authenticated.set(true);
    let settled = false;
    const result = run(authGuard).then((r) => {
      settled = true;
      return r;
    });
    await Promise.resolve();
    expect(settled).toBe(false); // pas de redirection tant que la session n'est pas restaurée
    resolveReady();
    expect(await result).toBe(true);
  });

  it('authGuard redirige un visiteur vers /login avec returnUrl', async () => {
    resolveReady();
    const result = (await run(authGuard, '/app/settings')) as UrlTree;
    expect(router.serializeUrl(result)).toBe('/login?returnUrl=%2Fapp%2Fsettings');
  });

  it('guestGuard laisse passer un visiteur', async () => {
    resolveReady();
    expect(await run(guestGuard)).toBe(true);
  });

  it('guestGuard renvoie un utilisateur connecté vers /app', async () => {
    authenticated.set(true);
    resolveReady();
    const result = (await run(guestGuard)) as UrlTree;
    expect(router.serializeUrl(result)).toBe('/app');
  });
});
