import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  CATEGORY_LABELS,
  EVENT_TYPE_LABELS,
  GitEvent,
  URGENCY_LABELS,
} from '../../../../core/models/git-event.model';
import { TimeAgoPipe } from '../../../../shared/pipes/time-ago.pipe';
import { Badge } from '../../../../shared/ui/badge/badge';

/** Panneau de détail : données brutes de l'événement + résultat de l'analyse IA. */
@Component({
  selector: 'app-event-detail',
  imports: [Badge, DatePipe, TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-detail.html',
  styleUrl: './event-detail.scss',
})
export class EventDetail {
  readonly event = input<GitEvent | null>(null);
  /** false pour un membre en lecture seule : le bouton de relance est masqué. */
  readonly canRetry = input(true);
  readonly retrying = input(false);
  readonly retryError = input<string | null>(null);

  readonly closed = output<void>();
  readonly toggleRead = output<GitEvent>();
  readonly retry = output<GitEvent>();

  protected readonly typeLabels = EVENT_TYPE_LABELS;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly urgencyLabels = URGENCY_LABELS;
}
