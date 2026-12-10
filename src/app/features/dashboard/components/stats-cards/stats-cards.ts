import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CATEGORIES, CATEGORY_LABELS, Category } from '../../../../core/models/git-event.model';

export interface DashboardStats {
  readonly total: number;
  readonly unread: number;
  readonly urgent: number;
  readonly pending: number;
  readonly failed: number;
  readonly byCategory: Record<Category, number>;
}

/** Indicateurs clés + répartition par catégorie. */
@Component({
  selector: 'app-stats-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stats-cards.html',
  styleUrl: './stats-cards.scss',
})
export class StatsCards {
  readonly stats = input.required<DashboardStats>();

  protected readonly rows = computed(() => {
    const { byCategory } = this.stats();
    const max = Math.max(1, ...CATEGORIES.map((c) => byCategory[c]));
    return CATEGORIES.map((category) => ({
      category,
      label: CATEGORY_LABELS[category],
      count: byCategory[category],
      percent: (byCategory[category] / max) * 100,
    }));
  });
}
