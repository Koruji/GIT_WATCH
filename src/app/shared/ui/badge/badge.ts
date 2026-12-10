import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type BadgeTone =
  | 'neutral'
  | 'bug'
  | 'feature'
  | 'refactor'
  | 'docs'
  | 'chore'
  | 'low'
  | 'medium'
  | 'high'
  | 'critical'
  | 'ok'
  | 'warn';

/** Pastille réutilisable (catégorie, urgence, statut, label). */
@Component({
  selector: 'app-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"badge tone-" + tone()' },
  templateUrl: './badge.html',
  styleUrl: './badge.scss',
})
export class Badge {
  readonly tone = input<BadgeTone>('neutral');
}
