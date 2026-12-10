import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { PublicShell } from './layout/public-shell/public-shell';
import { Shell } from './layout/shell/shell';

export const routes: Routes = [
  // --- Vitrine publique ---
  {
    path: '',
    component: PublicShell,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: "GitWatch · Surveillez vos dépôts GitHub avec l'IA",
        loadComponent: () => import('./features/public/landing/landing').then((m) => m.Landing),
      },
      {
        path: 'pricing',
        title: 'Tarifs · GitWatch',
        loadComponent: () => import('./features/public/pricing/pricing').then((m) => m.Pricing),
      },
    ],
  },

  // --- Authentification ---
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Connexion · GitWatch',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'signup',
    canActivate: [guestGuard],
    title: 'Créer un compte · GitWatch',
    loadComponent: () => import('./features/auth/signup/signup').then((m) => m.Signup),
  },

  // --- Application (réservée aux utilisateurs connectés) ---
  {
    path: 'app',
    component: Shell,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Dashboard · GitWatch',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'repositories',
        title: 'Dépôts surveillés · GitWatch',
        loadComponent: () =>
          import('./features/repositories/repositories').then((m) => m.Repositories),
      },
      {
        path: 'members',
        title: 'Membres · GitWatch',
        loadComponent: () => import('./features/members/members').then((m) => m.Members),
      },
      {
        path: 'profile',
        title: 'Mon profil · GitWatch',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'settings',
        title: 'Paramètres · GitWatch',
        loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
      },
    ],
  },
  // --- URL inconnue : page 404 (doit rester la dernière route) ---
  {
    path: '**',
    component: PublicShell,
    children: [
      {
        path: '',
        title: 'Page introuvable · GitWatch',
        loadComponent: () =>
          import('./features/public/not-found/not-found').then((m) => m.NotFound),
      },
    ],
  },
];
