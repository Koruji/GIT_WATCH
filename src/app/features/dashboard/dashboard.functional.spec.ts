import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, RecordedCall, provideFakeSupabase } from '../../../testing/fake-supabase';
import {
  REPO_ROWS,
  TEST_USER,
  flushAsync,
  makeEventRow,
  stubMatchMedia,
} from '../../../testing/fixtures';
import { DEFAULT_SETTINGS, User } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { GatewayService } from '../../core/services/gateway.service';
import { SettingsService } from '../../core/services/settings.service';
import { Dashboard } from './dashboard';

/**
 * Test fonctionnel : le vrai EventsService + les vrais composants, seul le réseau est simulé.
 * Parcours : chargement → liste → recherche → sélection → détail → relance d'analyse.
 */
describe('Dashboard (parcours fonctionnel)', () => {
  let fake: FakeSupabase;
  let fixture: ComponentFixture<Dashboard>;
  const gateway = { retryEvent: vi.fn(), addRepository: vi.fn() };

  const ROWS = [
    makeEventRow('e1', { title: 'fix: boucle de login', received_at: '2026-12-08T10:00:00Z' }),
    makeEventRow('e2', {
      title: 'feat: export CSV',
      received_at: '2026-12-08T11:00:00Z',
      status: 'failed',
      analyses: null,
    }),
  ];
  const responder = (rows: Record<string, unknown>[]) => (call: RecordedCall) => {
    const id = call.filters.find(([c]) => c === 'id');
    return { data: id ? (rows.find((r) => r['id'] === id[1]) ?? null) : rows, error: null };
  };

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const rows = (): HTMLButtonElement[] =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button.row'));
  const settle = async (): Promise<void> => {
    await flushAsync();
    fixture.detectChanges();
    await flushAsync();
    fixture.detectChanges();
  };

  const mount = async (): Promise<void> => {
    TestBed.inject(AuthService); // fake
    (
      TestBed.inject(AuthService) as unknown as { user: ReturnType<typeof signal<User | null>> }
    ).user.set(TEST_USER);
    fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    await settle();
  };

  beforeEach(() => {
    stubMatchMedia(false);
    Element.prototype.scrollIntoView = vi.fn();
    fake = new FakeSupabase();
    fake.respond('events', responder(ROWS));
    fake.respond('repositories', { data: REPO_ROWS });
    fake.respond('event_reads', { data: [] });
    gateway.retryEvent.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideFakeSupabase(fake),
        { provide: AuthService, useValue: { user: signal<User | null>(null) } },
        { provide: SettingsService, useValue: { settings: signal({ ...DEFAULT_SETTINGS }) } },
        { provide: GatewayService, useValue: gateway },
      ],
    });
  });

  it('affiche les événements les plus récents en premier avec leurs indicateurs', async () => {
    await mount();
    expect(rows().map((r) => r.textContent)).toEqual([
      expect.stringContaining('feat: export CSV'),
      expect.stringContaining('fix: boucle de login'),
    ]);
    expect(el().textContent).toContain('Analyse échouée');
  });

  it('filtre la liste à la saisie et annonce le nombre de résultats', async () => {
    await mount();
    const search = el().querySelector<HTMLInputElement>('input[type=search]')!;
    search.value = 'login';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toHaveLength(1);
    expect(el().querySelector('[role=status].visually-hidden')?.textContent).toContain(
      '1 événement(s)',
    );
  });

  it("ouvre le détail au clic, marque l'événement lu et le met en évidence", async () => {
    await mount();
    rows()[1].click();
    await settle();
    expect(el().querySelector('article.detail h2')?.textContent).toContain('fix: boucle de login');
    expect(rows()[1].getAttribute('aria-current')).toBe('true');
    expect(fake.callsTo('event_reads', 'insert')).toHaveLength(1);
  });

  it('referme le détail', async () => {
    await mount();
    rows()[0].click();
    await settle();
    el().querySelector<HTMLButtonElement>('button.close')!.click();
    await settle();
    expect(el().querySelector('article.detail')).toBeNull();
  });

  it("en mode mobile, amène le détail à l'écran et lui donne le focus", async () => {
    stubMatchMedia(true);
    await mount();
    rows()[0].click();
    await settle();
    const article = el().querySelector<HTMLElement>('article.detail')!;
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(article);
  });

  it('sur grand écran, ne déplace pas le focus ni le défilement', async () => {
    await mount();
    rows()[0].click();
    await settle();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("relance une analyse en échec et recharge l'événement", async () => {
    gateway.retryEvent.mockResolvedValue(undefined);
    await mount();
    rows()[0].click(); // e2, en échec
    await settle();
    fake.respond(
      'events',
      responder([ROWS[0], { ...ROWS[1], status: 'done', analyses: ROWS[0]['analyses'] }]),
    );
    const retry = Array.from(el().querySelectorAll('footer button')).find((b) =>
      b.textContent?.includes('Relancer'),
    ) as HTMLButtonElement;
    retry.click();
    await settle();
    expect(gateway.retryEvent).toHaveBeenCalledWith('e2');
    expect(el().textContent).not.toContain("L'analyse a échoué");
  });

  it("affiche l'erreur de la Gateway quand la relance échoue", async () => {
    gateway.retryEvent.mockRejectedValue(new Error('Le service est momentanément indisponible.'));
    await mount();
    rows()[0].click();
    await settle();
    const retry = Array.from(el().querySelectorAll('footer button')).find((b) =>
      b.textContent?.includes('Relancer'),
    ) as HTMLButtonElement;
    retry.click();
    await settle();
    expect(el().querySelector('article [role=alert]')?.textContent).toContain(
      'momentanément indisponible',
    );
    expect(retry.disabled).toBe(false); // on peut réessayer
  });

  it('affiche une erreur de chargement avec « Réessayer » qui recharge', async () => {
    fake.respond('events', { error: { message: 'x', status: 503 } });
    await mount();
    const alert = el().querySelector('p.alert[role=alert]')!;
    expect(alert.textContent).toContain('momentanément indisponible');

    fake.respond('events', responder(ROWS));
    alert.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(el().querySelector('p.alert')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it('signale la perte du temps réel avec un bouton « Actualiser »', async () => {
    await mount();
    fake.channelInstance.emitStatus('SUBSCRIBED');
    fake.channelInstance.emitStatus('TIMED_OUT');
    await settle();
    const alert = el().querySelector('p.alert[role=alert]')!;
    expect(alert.textContent).toContain('mises à jour en direct sont interrompues');
    fake.channelInstance.emitStatus('SUBSCRIBED');
    await settle();
    expect(el().querySelector('p.alert')).toBeNull();
  });

  it('« Tout marquer lu » vide le compteur de non lus', async () => {
    await mount();
    const all = Array.from(el().querySelectorAll('header button')).find((b) =>
      b.textContent?.includes('Tout marquer lu'),
    ) as HTMLButtonElement;
    all.click();
    await settle();
    expect(rows().every((r) => !r.classList.contains('unread'))).toBe(true);
  });
});
