import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_USER, flushAsync } from '../../../testing/fixtures';
import { Repository } from '../../core/models/git-event.model';
import { User } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { EventsService } from '../../core/services/events.service';
import { ToastService } from '../../core/services/toast.service';
import { Repositories } from './repositories';

const REPOS: Repository[] = [
  { id: 'r1', fullName: 'acme/api', defaultBranch: 'main', active: true, webhookStatus: 'ok' },
  {
    id: 'r2',
    fullName: 'acme/web',
    defaultBranch: 'develop',
    active: false,
    webhookStatus: 'error',
  },
];

describe('Repositories (parcours fonctionnel)', () => {
  let fixture: ComponentFixture<Repositories>;
  const repositories = signal<readonly Repository[]>(REPOS);
  const loading = signal(false);
  const error = signal<string | null>(null);
  const user = signal<User | null>(TEST_USER);
  const githubHookToken = signal<string | null>(null);
  const authorizeGitHubHooks = vi.fn(async () => undefined);
  const svc = {
    repositories,
    loading,
    error,
    eventCountByRepo: signal(new Map([['r1', 4]])),
    lastEventByRepo: signal(new Map([['r1', '2026-12-08T10:00:00Z']])),
    addRepository: vi.fn(),
    toggleRepository: vi.fn(),
  };
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await flushAsync();
    fixture.detectChanges();
  };
  const click = (label: string): void => {
    const b = Array.from(el().querySelectorAll('button')).find((x) =>
      x.textContent?.includes(label),
    );
    if (!b) throw new Error('Bouton introuvable : ' + label);
    b.click();
  };
  const fill = (id: string, value: string): void => {
    const input = el().querySelector<HTMLInputElement>('#' + id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async (): Promise<void> => {
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };

  beforeEach(() => {
    repositories.set(REPOS);
    loading.set(false);
    error.set(null);
    user.set(TEST_USER);
    githubHookToken.set('gho_test'); // GitHub déjà autorisé, sauf mention contraire
    authorizeGitHubHooks.mockClear();
    sessionStorage.clear();
    svc.addRepository.mockReset();
    svc.toggleRepository.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: EventsService, useValue: svc },
        { provide: AuthService, useValue: { user, githubHookToken, authorizeGitHubHooks } },
      ],
    });
    fixture = TestBed.createComponent(Repositories);
    fixture.detectChanges();
  });

  it('liste les dépôts avec statut du webhook et compteurs', () => {
    expect(el().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el().textContent).toContain('Webhook actif');
    expect(el().textContent).toContain('Webhook en erreur');
  });

  it('est en lecture seule pour un membre', () => {
    user.set({ ...TEST_USER, role: 'member' });
    fixture.detectChanges();
    expect(el().textContent).toContain('Lecture seule');
    expect(el().textContent).not.toContain('Ajouter un dépôt');
    const boxes = el().querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect(Array.from(boxes).every((b) => b.disabled)).toBe(true);
  });

  it('affiche les états vide et chargement', () => {
    repositories.set([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Aucun dépôt surveillé');
    loading.set(true);
    fixture.detectChanges();
    expect(el().querySelector('[role=status]')?.textContent).toContain('Chargement des dépôts');
  });

  it("affiche l'erreur de chargement dans une alerte", () => {
    error.set('Impossible de charger les données.');
    fixture.detectChanges();
    expect(el().querySelector('[role=alert]')?.textContent).toContain('Impossible de charger');
  });

  it('active / désactive la surveillance via le service', () => {
    el()
      .querySelectorAll<HTMLInputElement>('input[type=checkbox]')[1]
      .dispatchEvent(new Event('change'));
    expect(svc.toggleRepository).toHaveBeenCalledWith('r2');
  });

  it('chaque interrupteur a un nom accessible', () => {
    expect(el().textContent).toContain('Surveiller acme/api');
  });

  it("refuse un nom de dépôt invalide et l'explique (accessible)", async () => {
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'pas-un-depot');
    await submit();
    expect(svc.addRepository).not.toHaveBeenCalled();
    const input = el().querySelector('#fullName')!;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('fullName-error');
    expect(el().querySelector('#fullName-error')?.textContent).toContain('propriétaire/nom');
  });

  it("ajoute un dépôt puis affiche l'URL et le secret du webhook", async () => {
    svc.addRepository.mockResolvedValue({
      repository: {},
      webhook: {
        url: 'https://gw/webhooks/abc',
        secret: 's3cret',
        contentType: 'application/json',
        events: [],
      },
    });
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', ' acme/new ');
    await submit();
    expect(svc.addRepository).toHaveBeenCalledWith(' acme/new ', 'main');
    expect(el().textContent).toContain('https://gw/webhooks/abc');
    expect(el().textContent).toContain('s3cret');
    expect(el().querySelector('form')).toBeNull(); // formulaire refermé
  });

  it('passe par GitHub sans rien demander quand l’accès manque', async () => {
    githubHookToken.set(null);
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'acme/new');
    await submit();
    expect(authorizeGitHubHooks).toHaveBeenCalledWith('/app/repositories');
    expect(svc.addRepository).not.toHaveBeenCalled();
    expect(el().textContent).not.toContain('Autoriser GitHub');
  });

  it("n'affiche ni secret ni instructions quand le webhook est créé automatiquement", async () => {
    svc.addRepository.mockResolvedValue({
      repository: {},
      webhook: { url: 'u', secret: 's3cret', events: [], created: true },
    });
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'acme/new');
    await submit();
    expect(el().textContent).not.toContain('s3cret');
    expect(TestBed.inject(ToastService).toasts().at(-1)?.message).toContain('webhook créé');
  });

  it('explique pourquoi la création automatique a échoué et garde la méthode manuelle', async () => {
    svc.addRepository.mockResolvedValue({
      repository: {},
      webhook: {
        url: 'u',
        secret: 's3cret',
        events: [],
        created: false,
        error: 'Vous n’êtes pas administrateur de ce dépôt.',
      },
    });
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'acme/new');
    await submit();
    expect(el().textContent).toContain('pas administrateur');
    expect(el().textContent).toContain('s3cret');
  });

  const comeBackFromGitHub = async (): Promise<HTMLElement> => {
    sessionStorage.setItem(
      'gitwatch.repository-draft',
      JSON.stringify({ fullName: 'acme/new', defaultBranch: 'develop' }),
    );
    fixture = TestBed.createComponent(Repositories); // l'application est rechargée
    fixture.detectChanges();
    await settle();
    return el();
  };

  it('ajoute le dépôt tout seul au retour de GitHub', async () => {
    svc.addRepository.mockResolvedValue({ repository: {}, webhook: { created: true } });
    await comeBackFromGitHub();
    expect(svc.addRepository).toHaveBeenCalledWith('acme/new', 'develop');
    expect(el().querySelector('form')).toBeNull();
  });

  it('explique un compte GitHub déjà utilisé et permet l’ajout manuel', async () => {
    githubHookToken.set(null);
    window.history.replaceState(null, '', '?error_description=Identity+is+already+linked');
    svc.addRepository.mockResolvedValue({
      repository: {},
      webhook: { url: 'u', secret: 's3cret', events: [] },
    });
    const root = await comeBackFromGitHub();
    window.history.replaceState(null, '', '/');
    expect(root.querySelector('[role=alert]')?.textContent).toContain('déjà utilisé');
    expect(svc.addRepository).not.toHaveBeenCalled();
    await submit();
    expect(authorizeGitHubHooks).not.toHaveBeenCalled();
    expect(el().textContent).toContain('s3cret');
  });

  it('efface le secret de la page une fois le webhook configuré', async () => {
    svc.addRepository.mockResolvedValue({
      repository: {},
      webhook: { url: 'u', secret: 's3cret', contentType: 'application/json', events: [] },
    });
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'acme/new');
    await submit();
    click("J'ai configuré le webhook");
    fixture.detectChanges();
    expect(el().textContent).not.toContain('s3cret');
  });

  it("affiche l'erreur de la Gateway (limite du plan, dépôt déjà suivi, panne)", async () => {
    svc.addRepository.mockRejectedValue(
      new Error('Limite de 3 dépôts atteinte pour le plan Free.'),
    );
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'acme/new');
    await submit();
    expect(el().querySelector('form [role=alert]')?.textContent).toContain('Limite de 3 dépôts');
    expect(el().querySelector('form')).not.toBeNull(); // le formulaire reste ouvert pour corriger
    expect(el().querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
  });

  it('prévient quand la copie dans le presse-papiers échoue', async () => {
    svc.addRepository.mockResolvedValue({
      repository: {},
      webhook: { url: 'u', secret: 's', contentType: 'application/json', events: [] },
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    click('Ajouter un dépôt');
    fixture.detectChanges();
    fill('fullName', 'acme/new');
    await submit();
    click('Copier le secret');
    await settle();
    expect(TestBed.inject(ToastService).toasts().at(-1)?.message).toMatch(/Copie impossible/);
  });
});
