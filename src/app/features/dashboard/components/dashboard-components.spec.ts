import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, Repository } from '../../../core/models/git-event.model';
import { makeEvent } from '../../../../testing/fixtures';
import { EventDetail } from './event-detail/event-detail';
import { EventFiltersBar } from './event-filters/event-filters';
import { EventList } from './event-list/event-list';
import { StatsCards } from './stats-cards/stats-cards';

const text = (f: ComponentFixture<unknown>): string =>
  (f.nativeElement as HTMLElement).textContent ?? '';
const q = <T extends HTMLElement>(f: ComponentFixture<unknown>, selector: string): T | null =>
  (f.nativeElement as HTMLElement).querySelector<T>(selector);

describe('EventList', () => {
  let fixture: ComponentFixture<EventList>;
  const set = (inputs: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(EventList);
  });

  it('affiche un état de chargement', () => {
    set({ events: [], loading: true, totalCount: 0 });
    expect(q(fixture, '[role=status]')?.textContent).toContain('Chargement');
  });

  it("affiche un état vide quand aucun événement n'existe", () => {
    set({ events: [], loading: false, totalCount: 0 });
    expect(text(fixture)).toContain("Aucun événement pour l'instant");
  });

  it('distingue « rien reçu » de « rien ne correspond aux filtres »', () => {
    set({ events: [], loading: false, totalCount: 5 });
    expect(text(fixture)).toContain('ne correspond aux filtres');
  });

  it('affiche une ligne par événement avec catégorie et urgence', () => {
    set({
      events: [makeEvent({ id: 'a' }), makeEvent({ id: 'b', title: 'autre' })],
      totalCount: 2,
    });
    expect(fixture.nativeElement.querySelectorAll('button.row')).toHaveLength(2);
    expect(text(fixture)).toContain('Bug');
    expect(text(fixture)).toContain('Haute');
  });

  it('montre « Analyse en cours » et « Analyse échouée » sans analyse', () => {
    set({
      events: [
        makeEvent({ id: 'a', status: 'pending', analysis: null }),
        makeEvent({ id: 'b', status: 'failed', analysis: null }),
      ],
      totalCount: 2,
    });
    expect(text(fixture)).toContain('Analyse en cours');
    expect(text(fixture)).toContain('Analyse échouée');
  });

  it("émet l'identifiant au clic et marque la ligne courante (aria-current)", () => {
    const ids: string[] = [];
    set({
      events: [makeEvent({ id: 'a' }), makeEvent({ id: 'b' })],
      totalCount: 2,
      selectedId: 'b',
    });
    fixture.componentInstance.selected.subscribe((id) => ids.push(id));
    const rows = fixture.nativeElement.querySelectorAll(
      'button.row',
    ) as NodeListOf<HTMLButtonElement>;
    rows[0].click();
    expect(ids).toEqual(['a']);
    expect(rows[1].getAttribute('aria-current')).toBe('true');
    expect(rows[0].getAttribute('aria-current')).toBeNull();
  });

  it("annonce « Non lu » aux lecteurs d'écran (pas seulement en gras)", () => {
    set({
      events: [makeEvent({ read: false }), makeEvent({ id: 'b', read: true })],
      totalCount: 2,
    });
    const rows = fixture.nativeElement.querySelectorAll('button.row') as NodeListOf<HTMLElement>;
    expect(rows[0].textContent).toContain('Non lu');
    expect(rows[1].textContent).not.toContain('Non lu');
  });
});

describe('EventDetail', () => {
  let fixture: ComponentFixture<EventDetail>;
  const render = (
    event: ReturnType<typeof makeEvent> | null,
    extra: Record<string, unknown> = {},
  ): void => {
    fixture.componentRef.setInput('event', event);
    for (const [k, v] of Object.entries(extra)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
  };
  const button = (label: string): HTMLButtonElement =>
    Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => (b.textContent ?? '').includes(label)) as HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(EventDetail);
  });

  it("invite à sélectionner un événement quand il n'y en a pas", () => {
    render(null);
    expect(text(fixture)).toContain('Sélectionnez un événement');
  });

  it("affiche l'analyse : résumé, labels et modèle", () => {
    render(makeEvent());
    expect(text(fixture)).toContain('Corrige une boucle de redirection.');
    expect(text(fixture)).toContain('auth');
    expect(text(fixture)).toContain('test-model');
  });

  it("explique l'état « en cours » et « échec »", () => {
    render(makeEvent({ status: 'pending', analysis: null }));
    expect(text(fixture)).toContain('Analyse en cours');
    render(makeEvent({ status: 'failed', analysis: null }));
    expect(text(fixture)).toContain("L'analyse a échoué");
  });

  it("n'active « Relancer l'analyse » que pour un événement en échec", () => {
    render(makeEvent({ status: 'done' }));
    expect(button("Relancer l'analyse").disabled).toBe(true);
    render(makeEvent({ status: 'failed', analysis: null }));
    expect(button("Relancer l'analyse").disabled).toBe(false);
  });

  it('masque la relance pour un membre en lecture seule', () => {
    render(makeEvent({ status: 'failed', analysis: null }), { canRetry: false });
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Relancer');
  });

  it('émet retry, toggleRead et closed', () => {
    const emitted: string[] = [];
    const ev = makeEvent({ status: 'failed', analysis: null });
    render(ev);
    fixture.componentInstance.retry.subscribe(() => emitted.push('retry'));
    fixture.componentInstance.toggleRead.subscribe(() => emitted.push('toggle'));
    fixture.componentInstance.closed.subscribe(() => emitted.push('closed'));
    button("Relancer l'analyse").click();
    button('Marquer lu').click();
    (q(fixture, 'button.close') as HTMLButtonElement).click();
    expect(emitted).toEqual(['retry', 'toggle', 'closed']);
  });

  it('désactive la relance et change son libellé pendant la requête', () => {
    render(makeEvent({ status: 'failed', analysis: null }), { retrying: true });
    expect(button('Relance en cours').disabled).toBe(true);
  });

  it("affiche l'erreur de relance dans une alerte", () => {
    render(makeEvent({ status: 'failed', analysis: null }), {
      retryError: 'Service indisponible.',
    });
    expect(q(fixture, '[role=alert]')?.textContent).toContain('Service indisponible.');
  });

  it('le bouton de fermeture a un nom accessible', () => {
    render(makeEvent());
    expect(q(fixture, 'button.close')?.getAttribute('aria-label')).toBe('Fermer le détail');
  });
});

describe('EventFiltersBar', () => {
  let fixture: ComponentFixture<EventFiltersBar>;
  const repos: Repository[] = [
    { id: 'r1', fullName: 'acme/api', defaultBranch: 'main', active: true, webhookStatus: 'ok' },
  ];

  beforeEach(() => {
    fixture = TestBed.createComponent(EventFiltersBar);
    fixture.componentRef.setInput('filters', EMPTY_FILTERS);
    fixture.componentRef.setInput('repositories', repos);
    fixture.detectChanges();
  });

  it('émet la recherche saisie', () => {
    const patches: unknown[] = [];
    fixture.componentInstance.filtersChange.subscribe((p) => patches.push(p));
    const input = q<HTMLInputElement>(fixture, 'input[type=search]')!;
    input.value = 'login';
    input.dispatchEvent(new Event('input'));
    expect(patches).toEqual([{ search: 'login' }]);
  });

  it('émet null quand on revient à « Tous »', () => {
    const patches: unknown[] = [];
    fixture.componentInstance.filtersChange.subscribe((p) => patches.push(p));
    const select = fixture.nativeElement.querySelectorAll('select')[0] as HTMLSelectElement;
    select.value = 'r1';
    select.dispatchEvent(new Event('change'));
    select.value = '';
    select.dispatchEvent(new Event('change'));
    expect(patches).toEqual([{ repoId: 'r1' }, { repoId: null }]);
  });

  it('émet « non lus » et « réinitialiser »', () => {
    const patches: unknown[] = [];
    let resets = 0;
    fixture.componentInstance.filtersChange.subscribe((p) => patches.push(p));
    fixture.componentInstance.filtersReset.subscribe(() => resets++);
    const box = q<HTMLInputElement>(fixture, 'input[type=checkbox]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(patches).toEqual([{ unreadOnly: true }]);
    expect(resets).toBe(1);
  });

  it('chaque champ a une étiquette accessible', () => {
    const controls = fixture.nativeElement.querySelectorAll(
      'select, input',
    ) as NodeListOf<HTMLElement>;
    for (const c of Array.from(controls)) expect(c.closest('label'), c.outerHTML).not.toBeNull();
  });
});

describe('StatsCards', () => {
  it('affiche les indicateurs et la répartition par catégorie', () => {
    const fixture = TestBed.createComponent(StatsCards);
    fixture.componentRef.setInput('stats', {
      total: 10,
      unread: 4,
      urgent: 2,
      pending: 1,
      failed: 3,
      byCategory: { bug: 5, feature: 3, refactor: 1, docs: 1, chore: 0 },
    });
    fixture.detectChanges();
    expect(text(fixture)).toContain('10');
    expect(text(fixture)).toContain('1 / 3');
    const bar = fixture.nativeElement.querySelector('[aria-label="Bug : 5"]') as HTMLElement;
    expect(bar).not.toBeNull();
  });
});
