import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  CATEGORY_LABELS,
  EVENT_TYPE_LABELS,
  EventType,
  GitEvent,
  URGENCY_LABELS,
} from '../../../../core/models/git-event.model';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { Badge } from '../../../../shared/ui/badge/badge';

const TYPE_ICONS: Record<EventType, string> = {
  push: '⬆',
  pull_request: '⇄',
  branch_created: '⑂',
};

/** Liste des événements : sélection via un bouton par ligne (accessible au clavier). */
@Component({
  selector: 'app-event-list',
  imports: [Badge, TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-list.html',
  styleUrl: './event-list.scss',
})
export class EventList {
  readonly events = input.required<readonly GitEvent[]>();
  readonly loading = input(false);
  readonly totalCount = input(0);
  readonly selectedId = input<string | null>(null);
  readonly selected = output<string>();

  protected readonly icons = TYPE_ICONS;
  protected readonly typeLabels = EVENT_TYPE_LABELS;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly urgencyLabels = URGENCY_LABELS;
}
