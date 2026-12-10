import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, RecordedCall, provideFakeSupabase } from '../../../testing/fake-supabase';
import { REPO_ROWS, TEST_USER, makeEventRow } from '../../../testing/fixtures';
import { DEFAULT_SETTINGS, User } from '../models/user.model';
import { AuthService } from './auth.service';
import { EventsService } from './events.service';
import { GatewayService } from './gateway.service';
import { SettingsService } from './settings.service';
import { ToastService } from './toast.service';

describe('EventsService', () => {
  let fake: FakeSupabase;
  let svc: EventsService;
  let toast: ToastService;
  const user = signal<User | null>(null);
  const workspaces = signal([{ id: 't1', name: 'Espace de test', role: 'owner' }]);
  const gateway = { addRepository: vi.fn(), retryEvent: vi.fn() };
  const githubHookToken = signal<string | null>(null);
  const forgetGitHubHookToken = vi.fn();
  const settings = signal({ ...DEFAULT_SETTINGS });

  const ROWS = [
    makeEventRow('e1', {
      received_at: '2026-12-08T10:00:00Z',
      title: 'fix: login',
      author_login: 'ada',
    }),
    makeEventRow('e2', {
      received_at: '2026-12-08T11:00:00Z',
      title: 'feat: export',
      event_type: 'pull_request',
      pr_number: 7,
      analyses: {
        category: 'feature',
        urgency: 'critical',
        labels: ['export'],
        summary: 's',
        model: 'm',
        created_at: '2026-12-08T11:01:00Z',
      },
    }),
    makeEventRow('e3', {
      received_at: '2026-12-08T09:00:00Z',
      status: 'pending',
      analyses: null,
      repositories: { full_name: 'acme/web' },
      repository_id: 'r2',
    }),
  ];

  /** Réponse « événement unique » (filtre sur id) ou « liste » pour la table events. */
  const eventsResponder = (rows: Record<string, unknown>[]) => (call: RecordedCall) => {
    const idFilter = call.filters.find(([column]) => column === 'id');
    return {
      data: idFilter ? (rows.find((r) => r['id'] === idFilter[1]) ?? null) : rows,
      error: null,
    };
  };

  const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

  const signIn = async (): Promise<void> => {
    user.set(TEST_USER);
    TestBed.tick();
    await vi.waitFor(() => expect(svc.loading()).toBe(false));
    await flush();
  };

  beforeEach(() => {
    fake = new FakeSupabase();
    fake.respond('events', eventsResponder(ROWS));
    fake.respond('repositories', { data: REPO_ROWS });
    fake.respond('event_reads', { data: [{ event_id: 'e1' }] });
    user.set(null);
    workspaces.set([{ id: 't1', name: 'Espace de test', role: 'owner' }]);
    settings.set({ ...DEFAULT_SETTINGS });
    githubHookToken.set(null);
    forgetGitHubHookToken.mockReset();
    gateway.addRepository.mockReset();
    gateway.retryEvent.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideFakeSupabase(fake),
        {
          provide: AuthService,
          useValue: { user, workspaces, githubHookToken, forgetGitHubHookToken },
        },
        { provide: SettingsService, useValue: { settings } },
        { provide: GatewayService, useValue: gateway },
      ],
    });
    svc = TestBed.inject(EventsService);
    toast = TestBed.inject(ToastService);
  });

  describe('espaces de travail', () => {
    it("ne demande que les données de l'espace affiché", async () => {
      await signIn();
      for (const table of ['events', 'repositories']) {
        expect(fake.callsTo(table)[0].filters).toContainEqual(['tenant_id', 't1']);
      }
    });

    it("recharge les données quand on change d'espace", async () => {
      await signIn();
      user.set({ ...TEST_USER, tenantId: 't2', role: 'member' });
      TestBed.tick();
      await vi.waitFor(() => expect(svc.loading()).toBe(false));
      await flush();
      expect(fake.callsTo('events').at(-1)?.filters).toContainEqual(['tenant_id', 't2']);
      expect(fake.removeChannel).toHaveBeenCalled();
    });

    it("précise l'espace à la Gateway seulement quand il y en a plusieurs", async () => {
      await signIn();
      gateway.addRepository.mockRejectedValue(new Error('stop'));
      await expect(svc.addRepository('acme/x')).rejects.toThrow('stop');
      expect(gateway.addRepository).toHaveBeenLastCalledWith(
        'acme/x',
        undefined,
        undefined,
        undefined,
      );
      workspaces.update((list) => [...list, { id: 't2', name: 'Autre', role: 'member' }]);
      await expect(svc.addRepository('acme/x')).rejects.toThrow('stop');
      expect(gateway.addRepository).toHaveBeenLastCalledWith('acme/x', undefined, 't1', undefined);
    });
  });

  describe('webhook automatique', () => {
    const result = (created: boolean) => ({
      repository: { id: 'r9', fullName: 'acme/x', defaultBranch: 'main', webhookStatus: 'pending' },
      webhook: { url: 'u', secret: 's', contentType: 'application/json', events: [], created },
    });

    it('transmet le jeton GitHub à la Gateway et le garde si le webhook est créé', async () => {
      await signIn();
      githubHookToken.set('gho_test');
      gateway.addRepository.mockResolvedValue(result(true));
      await svc.addRepository('acme/x');
      expect(gateway.addRepository).toHaveBeenLastCalledWith(
        'acme/x',
        undefined,
        undefined,
        'gho_test',
      );
      expect(forgetGitHubHookToken).not.toHaveBeenCalled();
    });

    it('oublie le jeton quand la création automatique échoue', async () => {
      await signIn();
      githubHookToken.set('gho_test');
      gateway.addRepository.mockResolvedValue(result(false));
      await svc.addRepository('acme/x');
      expect(forgetGitHubHookToken).toHaveBeenCalled();
    });
  });

  describe('chargement', () => {
    it("ne charge rien tant que personne n'est connecté", () => {
      TestBed.tick();
      expect(fake.calls).toHaveLength(0);
      expect(svc.events()).toEqual([]);
    });

    it('charge et convertit les lignes SQL en modèles camelCase', async () => {
      await signIn();
      expect(svc.events()).toHaveLength(3);
      const e2 = svc.events().find((e) => e.id === 'e2');
      expect(e2).toMatchObject({
        repoFullName: 'acme/api',
        eventType: 'pull_request',
        prNumber: 7,
        analysis: { category: 'feature', urgency: 'critical', createdAt: '2026-12-08T11:01:00Z' },
      });
      expect(svc.events().find((e) => e.id === 'e3')?.analysis).toBeNull();
      expect(svc.repositories().map((r) => r.fullName)).toEqual(['acme/api', 'acme/web']);
    });

    it("lit l'état lu / non lu de l'utilisateur", async () => {
      await signIn();
      expect(svc.events().find((e) => e.id === 'e1')?.read).toBe(true);
      expect(svc.events().find((e) => e.id === 'e2')?.read).toBe(false);
    });

    it('tolère une analyse renvoyée sous forme de tableau', async () => {
      fake.respond(
        'events',
        eventsResponder([
          makeEventRow('e1', {
            analyses: [
              {
                category: 'docs',
                urgency: 'low',
                labels: [],
                summary: '',
                model: 'm',
                created_at: 'x',
              },
            ],
          }),
        ]),
      );
      await signIn();
      expect(svc.events()[0].analysis?.category).toBe('docs');
    });

    it('expose une erreur de chargement lisible (sans fuite technique)', async () => {
      fake.respond('events', {
        error: { message: 'relation "events" does not exist', code: '42P01' },
      });
      await signIn();
      expect(svc.error()).toBe('Impossible de charger les données. Vérifiez votre connexion.');
    });

    it('reconnaît une panne serveur au chargement', async () => {
      fake.respond('repositories', { error: { message: 'x', status: 503 } });
      await signIn();
      expect(svc.error()).toMatch(/momentanément indisponible/);
    });

    it("reload() recharge et efface l'erreur", async () => {
      fake.respond('events', { error: { message: 'x', status: 503 } });
      await signIn();
      expect(svc.error()).not.toBeNull();
      fake.respond('events', eventsResponder(ROWS));
      await svc.reload();
      expect(svc.error()).toBeNull();
      expect(svc.events()).toHaveLength(3);
    });

    it('vide tout à la déconnexion', async () => {
      await signIn();
      user.set(null);
      TestBed.tick();
      expect(svc.events()).toEqual([]);
      expect(fake.removeChannel).toHaveBeenCalled();
    });
  });

  describe('filtres et statistiques', () => {
    beforeEach(signIn);

    it('trie du plus récent au plus ancien', () => {
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e2', 'e1', 'e3']);
    });

    it('filtre par recherche (titre, auteur, label, dépôt)', () => {
      svc.patchFilters({ search: 'export' });
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e2']);
      svc.patchFilters({ search: 'ACME/WEB' });
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e3']);
    });

    it('filtre par type, urgence, catégorie et dépôt', () => {
      svc.patchFilters({ eventType: 'pull_request' });
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e2']);
      svc.resetFilters();
      svc.patchFilters({ urgency: 'medium' });
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e1']);
      svc.resetFilters();
      svc.patchFilters({ repoId: 'r2' });
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e3']);
    });

    it('filtre les non lus', () => {
      svc.patchFilters({ unreadOnly: true });
      expect(svc.filteredEvents().map((e) => e.id)).toEqual(['e2', 'e3']);
    });

    it('resetFilters() respecte le réglage « non lus par défaut »', () => {
      settings.set({ ...DEFAULT_SETTINGS, unreadOnlyByDefault: true });
      svc.resetFilters();
      expect(svc.filters().unreadOnly).toBe(true);
    });

    it('calcule les indicateurs', () => {
      expect(svc.stats()).toMatchObject({ total: 3, unread: 2, urgent: 1, pending: 1, failed: 0 });
      expect(svc.stats().byCategory.feature).toBe(2);
    });

    it('compte les événements et date le dernier par dépôt', () => {
      expect(svc.eventCountByRepo().get('r1')).toBe(2);
      expect(svc.lastEventByRepo().get('r1')).toBe('2026-12-08T11:00:00Z');
    });
  });

  describe('lu / non lu', () => {
    beforeEach(signIn);

    it('select() ouvre le détail et marque lu', async () => {
      svc.select('e2');
      expect(svc.selectedEvent()?.id).toBe('e2');
      expect(svc.selectedEvent()?.read).toBe(true); // mise à jour optimiste
      await flush();
      expect(fake.callsTo('event_reads', 'insert').at(-1)?.payload).toEqual({
        user_id: 'u1',
        event_id: 'e2',
      });
    });

    it('markRead(false) supprime la ligne event_reads', async () => {
      await svc.markRead('e1', false);
      expect(svc.events().find((e) => e.id === 'e1')?.read).toBe(false);
      const del = fake.callsTo('event_reads', 'delete').at(-1);
      expect(del?.filters).toEqual([
        ['user_id', 'u1'],
        ['event_id', 'e1'],
      ]);
    });

    it("annule la mise à jour optimiste et prévient par un toast en cas d'échec", async () => {
      fake.respond('event_reads.insert', { error: { message: 'x', status: 503 } });
      await svc.markRead('e2', true);
      expect(svc.events().find((e) => e.id === 'e2')?.read).toBe(false);
      expect(toast.toasts().at(-1)).toMatchObject({ kind: 'error' });
      expect(svc.error()).toBeNull(); // une erreur d'action n'écrase pas l'écran
    });

    it("markAllRead() marque tout et annule en cas d'échec", async () => {
      await svc.markAllRead();
      expect(svc.stats().unread).toBe(0);

      await svc.markRead('e2', false);
      await svc.markRead('e3', false);
      fake.respond('event_reads.insert', { error: { message: 'x' } });
      await svc.markAllRead();
      expect(svc.stats().unread).toBe(2);
      expect(toast.toasts().length).toBeGreaterThan(0);
    });
  });

  describe('dépôts', () => {
    beforeEach(signIn);

    it("toggleRepository() inverse l'état et enregistre", async () => {
      await svc.toggleRepository('r2');
      expect(svc.repositories().find((r) => r.id === 'r2')?.active).toBe(true);
      expect(fake.callsTo('repositories', 'update').at(-1)?.payload).toEqual({ active: true });
    });

    it('toggleRepository() revient en arrière si la base refuse (RLS)', async () => {
      fake.respond('repositories.update', {
        error: { code: '42501', message: 'permission denied' },
      });
      await svc.toggleRepository('r2');
      expect(svc.repositories().find((r) => r.id === 'r2')?.active).toBe(false);
      expect(toast.toasts().at(-1)?.message).toMatch(/droits/);
    });

    it('addRepository() insère le dépôt dans la liste triée', async () => {
      gateway.addRepository.mockResolvedValue({
        repository: {
          id: 'r0',
          fullName: 'acme/aaa',
          defaultBranch: 'main',
          webhookStatus: 'pending',
        },
        webhook: { url: 'u', secret: 's', contentType: 'json', events: [] },
      });
      await svc.addRepository('acme/aaa');
      expect(svc.repositories().map((r) => r.fullName)).toEqual([
        'acme/aaa',
        'acme/api',
        'acme/web',
      ]);
    });

    it("addRepository() propage l'erreur de la Gateway à l'appelant", async () => {
      gateway.addRepository.mockRejectedValue(new Error('Limite du plan atteinte.'));
      await expect(svc.addRepository('acme/x')).rejects.toThrow('Limite du plan atteinte.');
    });
  });

  describe("relance d'analyse", () => {
    beforeEach(signIn);

    it("appelle la Gateway puis recharge l'événement", async () => {
      gateway.retryEvent.mockResolvedValue(undefined);
      fake.respond('events', eventsResponder([{ ...ROWS[2], status: 'done' }]));
      await svc.retryAnalysis('e3');
      expect(gateway.retryEvent).toHaveBeenCalledWith('e3');
      expect(svc.events().find((e) => e.id === 'e3')?.status).toBe('done');
    });

    it("n'avale pas l'erreur de la Gateway", async () => {
      gateway.retryEvent.mockRejectedValue(new Error("Cet événement n'est pas en échec."));
      await expect(svc.retryAnalysis('e3')).rejects.toThrow(/pas en échec/);
    });
  });

  describe('temps réel', () => {
    beforeEach(signIn);

    it('ajoute un nouvel événement reçu en direct', async () => {
      fake.respond('events', eventsResponder([...ROWS, makeEventRow('e9', { title: 'nouveau' })]));
      fake.channelInstance.emit('events', { eventType: 'INSERT', new: { id: 'e9' } });
      await vi.waitFor(() => expect(svc.events().some((e) => e.id === 'e9')).toBe(true));
    });

    it('retire un événement supprimé', () => {
      fake.channelInstance.emit('events', { eventType: 'DELETE', old: { id: 'e1' } });
      expect(svc.events().some((e) => e.id === 'e1')).toBe(false);
    });

    it('rafraîchit un événement quand son analyse arrive', async () => {
      fake.respond(
        'events',
        eventsResponder([{ ...ROWS[2], status: 'done', analyses: ROWS[0]['analyses'] }]),
      );
      fake.channelInstance.emit('analyses', { eventType: 'INSERT', new: { event_id: 'e3' } });
      await vi.waitFor(() =>
        expect(svc.events().find((e) => e.id === 'e3')?.analysis).not.toBeNull(),
      );
    });

    it('signale la coupure du temps réel puis recharge au retour', async () => {
      fake.channelInstance.emitStatus('SUBSCRIBED');
      expect(svc.realtimeDown()).toBe(false);

      fake.channelInstance.emitStatus('CHANNEL_ERROR');
      expect(svc.realtimeDown()).toBe(true);

      const before = fake.callsTo('events').length;
      fake.channelInstance.emitStatus('SUBSCRIBED');
      expect(svc.realtimeDown()).toBe(false);
      await vi.waitFor(() => expect(fake.callsTo('events').length).toBeGreaterThan(before));
    });

    it('ne considère pas la fermeture volontaire (déconnexion) comme une panne', () => {
      const channel = fake.channelInstance;
      user.set(null);
      TestBed.tick();
      channel.emitStatus('CLOSED');
      expect(svc.realtimeDown()).toBe(false);
    });

    it("prévient (sans planter) quand le rafraîchissement d'un événement échoue", async () => {
      fake.respond('events', (call) =>
        call.filters.length
          ? { data: null, error: { message: 'x', status: 503 } }
          : { data: ROWS, error: null },
      );
      fake.channelInstance.emit('events', { eventType: 'UPDATE', new: { id: 'e1' } });
      await vi.waitFor(() => expect(toast.toasts().length).toBeGreaterThan(0));
      expect(svc.events()).toHaveLength(3);
    });
  });
});
