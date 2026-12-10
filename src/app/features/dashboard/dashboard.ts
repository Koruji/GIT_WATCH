import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { GitEvent } from '../../core/models/git-event.model';
import { canManage } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { EventsService } from '../../core/services/events.service';
import { EventDetail } from './components/event-detail/event-detail';
import { EventFiltersBar } from './components/event-filters/event-filters';
import { EventList } from './components/event-list/event-list';
import { StatsCards } from './components/stats-cards/stats-cards';

/** Page « conteneur » : orchestre le service et les composants présentationnels. */
@Component({
  selector: 'app-dashboard',
  imports: [StatsCards, EventFiltersBar, EventList, EventDetail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  protected readonly svc = inject(EventsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthService);
  protected readonly manager = computed(() => canManage(this.auth.user()?.role));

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
