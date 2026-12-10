import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  Category,
  EVENT_TYPES,
  EVENT_TYPE_LABELS,
  EventFilters,
  EventType,
  Repository,
  URGENCIES,
  URGENCY_LABELS,
  Urgency,
} from '../../../../core/models/git-event.model';

const valueOf = (event: Event): string =>
  (event.target as HTMLInputElement | HTMLSelectElement).value;

/** Barre de filtres : composant « présentationnel », l'état vit dans EventsService. */
@Component({
  selector: 'app-event-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-filters.html',
  styleUrl: './event-filters.scss',
})
export class EventFiltersBar {
  readonly filters = input.required<EventFilters>();
  readonly repositories = input.required<readonly Repository[]>();

  readonly filtersChange = output<Partial<EventFilters>>();
  readonly filtersReset = output<void>();

  protected readonly eventTypes = EVENT_TYPES;
  protected readonly categories = CATEGORIES;
  protected readonly urgencies = URGENCIES;
  protected readonly typeLabels = EVENT_TYPE_LABELS;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly urgencyLabels = URGENCY_LABELS;

  protected readonly valueOf = valueOf;
  protected readonly checkedOf = (event: Event): boolean =>
    (event.target as HTMLInputElement).checked;
  protected asType = (v: string): EventType | null => (v ? (v as EventType) : null);
  protected asCategory = (v: string): Category | null => (v ? (v as Category) : null);
  protected asUrgency = (v: string): Urgency | null => (v ? (v as Urgency) : null);
}
