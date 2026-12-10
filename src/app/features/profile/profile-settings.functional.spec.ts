import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_USER, flushAsync } from '../../../testing/fixtures';
import { DEFAULT_SETTINGS, User } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { SettingsService } from '../../core/services/settings.service';
import { Settings } from '../settings/settings';
import { Profile } from './profile';

const setField = (root: HTMLElement, id: string, value: string): void => {
  const input = root.querySelector<HTMLInputElement>('#' + id)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

describe('Profile (parcours fonctionnel)', () => {
  const user = signal<User | null>(TEST_USER);
  const auth = {
    user,
    initials: () => 'AL',
    updateProfile: vi.fn(),
    updateWorkspaceName: vi.fn(),
    changePassword: vi.fn(),
    logout: vi.fn(async () => undefined),
  };

  const mount = () => {
    const fixture = TestBed.createComponent(Profile);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  };
  const submit = async (root: HTMLElement, index: number): Promise<void> => {
    root.querySelectorAll('form')[index].dispatchEvent(new Event('submit'));
    await flushAsync();
  };

  beforeEach(() => {
    user.set(TEST_USER);
    Object.values(auth).forEach(
      (f) =>
        typeof f === 'function' && 'mockReset' in f && (f as ReturnType<typeof vi.fn>).mockReset(),
    );
    auth.logout.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
  });

  it("affiche l'identité : nom, rôle, espace de travail", () => {
    const { root } = mount();
    expect(root.textContent).toContain('Ada Lovelace');
    expect(root.textContent).toContain('Propriétaire');
    expect(root.textContent).toContain('Espace de test');
  });

  it("n'autorise « Enregistrer » qu'après une modification", () => {
    const { root, fixture } = mount();
    const save = root.querySelector<HTMLButtonElement>('form button[type=submit]')!;
    expect(save.disabled).toBe(true);
    setField(root, 'displayName', 'Ada L.');
    fixture.detectChanges();
    expect(save.disabled).toBe(false);
  });

  it('enregistre le profil et confirme', async () => {
    auth.updateProfile.mockResolvedValue(undefined);
    const { root, fixture } = mount();
    setField(root, 'displayName', 'Ada L.');
    await submit(root, 0);
    fixture.detectChanges();
    expect(auth.updateProfile).toHaveBeenCalledWith({
      displayName: 'Ada L.',
      email: 'ada@example.com',
    });
    expect(root.querySelector('.feedback')?.textContent).toContain('Profil mis à jour');
    expect(root.querySelector('.feedback')?.getAttribute('role')).toBe('status');
  });

  it("annonce l'échec de l'enregistrement dans une alerte", async () => {
    auth.updateProfile.mockRejectedValue(new Error('Impossible de mettre à jour le profil.'));
    const { root, fixture } = mount();
    setField(root, 'displayName', 'Ada L.');
    await submit(root, 0);
    fixture.detectChanges();
    expect(root.querySelector('.feedback.err')?.textContent).toContain(
      'Impossible de mettre à jour',
    );
    expect(root.querySelector('.feedback.err')?.getAttribute('role')).toBe('alert');
  });

  it('refuse un nom vide avec un message relié au champ', async () => {
    const { root, fixture } = mount();
    setField(root, 'displayName', '');
    await submit(root, 0);
    fixture.detectChanges();
    expect(auth.updateProfile).not.toHaveBeenCalled();
    expect(root.querySelector('#displayName')?.getAttribute('aria-describedby')).toBe(
      'displayName-error',
    );
  });

  it('masque la section mot de passe pour un compte GitHub', () => {
    user.set({ ...TEST_USER, hasPassword: false });
    const { root } = mount();
    expect(root.textContent).not.toContain('Mot de passe actuel');
  });

  it('refuse deux mots de passe différents', async () => {
    const { root, fixture } = mount();
    setField(root, 'currentPassword', 'ancien-mdp');
    setField(root, 'newPassword', 'nouveau-mdp');
    setField(root, 'confirmPassword', 'autre-chose');
    await submit(root, 1);
    fixture.detectChanges();
    expect(auth.changePassword).not.toHaveBeenCalled();
    expect(root.textContent).toContain('ne correspondent pas');
  });

  it('change le mot de passe et affiche les erreurs du service', async () => {
    auth.changePassword.mockRejectedValueOnce(new Error('Mot de passe actuel incorrect.'));
    const { root, fixture } = mount();
    for (const [id, v] of [
      ['currentPassword', 'ancien-mdp'],
      ['newPassword', 'nouveau-mdp'],
      ['confirmPassword', 'nouveau-mdp'],
    ])
      setField(root, id, v);
    await submit(root, 1);
    fixture.detectChanges();
    expect(root.textContent).toContain('Mot de passe actuel incorrect.');

    auth.changePassword.mockResolvedValueOnce(undefined);
    await submit(root, 1);
    fixture.detectChanges();
    expect(root.textContent).toContain('Mot de passe modifié.');
  });

  it("déconnecte et retourne à l'accueil", async () => {
    const { root } = mount();
    Array.from(root.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Se déconnecter'))!
      .click();
    await flushAsync();
    expect(auth.logout).toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/');
  });
});

describe('Settings (parcours fonctionnel)', () => {
  const current = signal({ ...DEFAULT_SETTINGS });
  const saveError = signal<string | null>(null);
  const settings = { settings: current, saveError, update: vi.fn(), reset: vi.fn() };

  const mount = () => {
    const fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  };

  beforeEach(() => {
    current.set({ ...DEFAULT_SETTINGS });
    saveError.set(null);
    settings.update.mockReset();
    settings.reset.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: SettingsService, useValue: settings }],
    });
  });

  it('applique immédiatement le thème choisi', () => {
    const { root } = mount();
    const dark = root.querySelector<HTMLInputElement>('input[name=theme][value=dark]')!;
    dark.dispatchEvent(new Event('change'));
    expect(settings.update).toHaveBeenCalledWith({ theme: 'dark' });
  });

  it('change la densité', () => {
    const { root } = mount();
    root
      .querySelector<HTMLInputElement>('input[name=density][value=compact]')!
      .dispatchEvent(new Event('change'));
    expect(settings.update).toHaveBeenCalledWith({ density: 'compact' });
  });

  it("règle le seuil d'urgence des notifications", () => {
    const { root } = mount();
    const select = root.querySelector<HTMLSelectElement>('#minUrgency')!;
    select.value = 'critical';
    select.dispatchEvent(new Event('change'));
    expect(settings.update).toHaveBeenCalledWith({ notifyMinUrgency: 'critical' });
  });

  it('désactive le seuil quand les e-mails sont coupés', () => {
    current.set({ ...DEFAULT_SETTINGS, emailNotifications: false });
    const { root } = mount();
    expect(root.querySelector<HTMLSelectElement>('#minUrgency')!.disabled).toBe(true);
  });

  it('active / coupe les notifications e-mail', () => {
    const { root } = mount();
    const box = root.querySelector<HTMLInputElement>('.switch-row input[type=checkbox]')!;
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(settings.update).toHaveBeenCalledWith({ emailNotifications: false });
  });

  it('réinitialise les réglages', () => {
    const { root } = mount();
    Array.from(root.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Réinitialiser'))!
      .click();
    expect(settings.reset).toHaveBeenCalled();
  });

  it("affiche l'erreur d'enregistrement en base dans une alerte", () => {
    saveError.set("Vos réglages n'ont pas pu être enregistrés en base.");
    const { root } = mount();
    expect(root.querySelector('[role=alert]')?.textContent).toContain(
      "n'ont pas pu être enregistrés",
    );
  });
});
