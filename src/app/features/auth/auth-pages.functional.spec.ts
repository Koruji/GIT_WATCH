import { Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { Login } from './login/login';
import { Signup } from './signup/signup';

const auth = {
  login: vi.fn(),
  signUp: vi.fn(),
  signInWithGitHub: vi.fn(),
  user: signal(null),
};

const setup = async (path: string, component: Type<unknown>) => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'login', component: Login },
        { path: 'signup', component: Signup },
        { path: 'app', component: Login }, // cible factice
        { path: 'app/settings', component: Login },
      ]),
      { provide: AuthService, useValue: auth },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(path, component as Type<Login>);
  return harness;
};

const fill = (root: HTMLElement, values: Record<string, string>): void => {
  for (const [id, value] of Object.entries(values)) {
    const input = root.querySelector<HTMLInputElement>('#' + id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
};
const submit = (root: HTMLElement): void => {
  root.querySelector('form')!.dispatchEvent(new Event('submit'));
};

describe('Login', () => {
  beforeEach(() => {
    auth.login.mockReset();
    auth.signInWithGitHub.mockReset();
  });

  it("n'envoie rien si le formulaire est invalide, affiche les erreurs et donne le focus au premier champ", async () => {
    const harness = await setup('/login', Login);
    const root = harness.routeNativeElement as HTMLElement;
    document.body.appendChild(root);
    submit(root);
    harness.detectChanges();
    expect(auth.login).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Saisissez une adresse email valide.');
    const email = root.querySelector<HTMLInputElement>('#email')!;
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('email-error');
    expect(root.querySelector('#email-error')).not.toBeNull();
    expect(document.activeElement).toBe(email);
    root.remove();
  });

  it('connecte puis redirige vers /app par défaut', async () => {
    auth.login.mockResolvedValue(undefined);
    const harness = await setup('/login', Login);
    const root = harness.routeNativeElement as HTMLElement;
    fill(root, { email: 'ada@example.com', password: 'motdepasse' });
    submit(root);
    await harness.fixture.whenStable();
    expect(auth.login).toHaveBeenCalledWith('ada@example.com', 'motdepasse');
    expect(TestBed.inject(Router).url).toBe('/app');
  });

  it('retourne vers la page demandée (returnUrl interne)', async () => {
    auth.login.mockResolvedValue(undefined);
    const harness = await setup('/login?returnUrl=%2Fapp%2Fsettings', Login);
    fill(harness.routeNativeElement as HTMLElement, { email: 'a@b.fr', password: 'motdepasse' });
    submit(harness.routeNativeElement as HTMLElement);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/app/settings');
  });

  it('refuse une redirection externe (open redirect)', async () => {
    auth.login.mockResolvedValue(undefined);
    const harness = await setup('/login?returnUrl=%2F%2Fevil.example', Login);
    fill(harness.routeNativeElement as HTMLElement, { email: 'a@b.fr', password: 'motdepasse' });
    submit(harness.routeNativeElement as HTMLElement);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/app');
  });

  it("affiche l'erreur de connexion dans une alerte et réactive le bouton", async () => {
    auth.login.mockRejectedValue(new Error('Email ou mot de passe incorrect.'));
    const harness = await setup('/login', Login);
    const root = harness.routeNativeElement as HTMLElement;
    fill(root, { email: 'a@b.fr', password: 'motdepasse' });
    submit(root);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain(
      'Email ou mot de passe incorrect.',
    );
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('affiche aussi les erreurs de la connexion GitHub', async () => {
    auth.signInWithGitHub.mockRejectedValue(
      new Error('Le service est momentanément indisponible.'),
    );
    const harness = await setup('/login', Login);
    const root = harness.routeNativeElement as HTMLElement;
    const github = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('GitHub'),
    )!;
    github.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('momentanément indisponible');
  });
});

describe('Signup', () => {
  beforeEach(() => {
    auth.signUp.mockReset();
  });
  const values = {
    displayName: ' Ada ',
    workspaceName: ' Acme ',
    email: 'ada@example.com',
    password: 'motdepasse',
  };

  it("demande de vérifier la boîte mail quand la confirmation d'e-mail est requise", async () => {
    auth.signUp.mockResolvedValue({ needsEmailConfirmation: true });
    const harness = await setup('/signup', Signup);
    const root = harness.routeNativeElement as HTMLElement;
    fill(root, values);
    submit(root);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Ada', workspaceName: 'Acme' }),
    );
    expect(root.textContent).toContain('Vérifiez votre boîte mail');
    expect(root.textContent).toContain('ada@example.com');
    expect(TestBed.inject(Router).url).toBe('/signup');
  });

  it('redirige vers /app quand la session est ouverte directement', async () => {
    auth.signUp.mockResolvedValue({ needsEmailConfirmation: false });
    const harness = await setup('/signup', Signup);
    fill(harness.routeNativeElement as HTMLElement, values);
    submit(harness.routeNativeElement as HTMLElement);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/app');
  });

  it("affiche l'erreur « compte déjà existant »", async () => {
    auth.signUp.mockRejectedValue(new Error('Un compte existe déjà avec cet email.'));
    const harness = await setup('/signup', Signup);
    const root = harness.routeNativeElement as HTMLElement;
    fill(root, values);
    submit(root);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('existe déjà');
  });

  it('valide chaque champ (mot de passe de 8 caractères minimum)', async () => {
    const harness = await setup('/signup', Signup);
    const root = harness.routeNativeElement as HTMLElement;
    fill(root, { ...values, password: 'court' });
    submit(root);
    harness.detectChanges();
    expect(auth.signUp).not.toHaveBeenCalled();
    expect(root.querySelector('#password-error')?.textContent).toContain('8 caractères');
  });

  it('affiche le plan choisi sur la page Tarifs', async () => {
    const harness = await setup('/signup?plan=pro', Signup);
    expect((harness.routeNativeElement as HTMLElement).textContent).toContain(
      'Plan sélectionné : Pro',
    );
  });
});
