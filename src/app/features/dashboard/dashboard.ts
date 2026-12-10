import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { GitEvent } from '../../core/models/git-event.model';
import { EventsService } from '../../core/services/events.service';
import { EventDetail } from './components/event-detail';
import { EventFiltersBar } from './components/event-filters';
import { EventList } from './components/event-list';
import { StatsCards } from './components/stats-cards';

/** Page « conteneur » : orchestre le service et les composants présentationnels. */
@Component({
  selector: 'app-dashboard',
  imports: [StatsCards, EventFiltersBar, EventList, EventDetail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="head">
      <div>
        <h1>Activité des dépôts</h1>
        <p class="sub">Push, pull requests et branches analysés par l'IA.</p>
      </div>
      <div class="actions">
        <button type="button" class="btn" (click)="svc.markAllRead()">Tout marquer lu</button>
      </div>
    </header>

    @if (svc.error(); as message) {
      <p class="alert" role="alert">
        <span>{{ message }}</span>
        <button type="button" class="btn" (click)="svc.reload()">Réessayer</button>
      </p>
    }

    @if (svc.realtimeDown()) {
      <p class="alert" role="alert">
        <span>Les mises à jour en direct sont interrompues : la liste peut être en retard.</span>
        <button type="button" class="btn" (click)="svc.reload()">Actualiser</button>
      </p>
    }

    <p class="visually-hidden" role="status">
      {{ svc.filteredEvents().length }} événement(s) affiché(s).
    </p>

    <app-stats-cards [stats]="svc.stats()" />

    <app-event-filters
      [filters]="svc.filters()"
      [repositories]="svc.repositories()"
      (filtersChange)="svc.patchFilters($event)"
      (filtersReset)="svc.resetFilters()"
    />

    <div class="split">
      <app-event-list
        [events]="svc.filteredEvents()"
        [loading]="svc.loading()"
        [totalCount]="svc.stats().total"
        [selectedId]="svc.selectedEvent()?.id ?? null"
        (selected)="onSelect($event)"
      />
      <app-event-detail
        [event]="svc.selectedEvent()"
        (closed)="svc.select(null)"
        [retrying]="retrying()"
        [retryError]="retryError()"
        (toggleRead)="onToggleRead($event)"
        (retry)="onRetry($event)"
      />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    /* Grand écran : la page tient dans la fenêtre, seules la liste et le détail défilent. */
    @media (min-width: 1101px) {
      :host {
        height: calc(100dvh - 3rem);
      }
      .split {
        flex: 1;
        min-height: 420px;
      }
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 1rem;
    }
    h1 {
      font-size: 1.5rem;
    }
    .sub {
      margin: 0.125rem 0 0;
      color: var(--text-muted);
    }
    .alert {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 1rem;
      margin: 0;
      padding: 0.625rem 0.75rem;
      border-radius: 8px;
      background: var(--danger-bg);
      color: var(--danger-fg);
    }
    .actions {
      display: flex;
      gap: 0.5rem;
    }
    .split {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(320px, 2fr);
      gap: 1rem;
      align-items: stretch;
      min-height: 0;
    }
    @media (max-width: 1100px) {
      .split {
        grid-template-columns: 1fr;
      }
      /* Mobile : le détail s'affiche au-dessus de la liste. */
      app-event-detail {
        order: -1;
      }
    }
  `,
})
export class Dashboard {
  protected readonly svc = inject(EventsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly retrying = signal(false);
  protected readonly retryError = signal<string | null>(null);

  /** Sélectionne un événement ; en mode mobile, amène le détail (placé au-dessus) à l'écran. */
  protected onSelect(id: string): void {
    this.svc.select(id);
    if (!window.matchMedia('(max-width: 1100px)').matches) return;
    afterNextRender(
      () => {
        const detail = this.host.nativeElement.querySelector<HTMLElement>(
          'app-event-detail article',
        );
        detail?.scrollIntoView({ block: 'start' });
        detail?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected async onRetry(event: GitEvent): Promise<void> {
    if (this.retrying()) return;
    this.retrying.set(true);
    this.retryError.set(null);
    try {
      await this.svc.retryAnalysis(event.id);
    } catch (e) {
      this.retryError.set(e instanceof Error ? e.message : "Impossible de relancer l'analyse.");
    } finally {
      this.retrying.set(false);
    }
  }

  protected onToggleRead(event: GitEvent): void {
    this.svc.markRead(event.id, !event.read);
  }
}
