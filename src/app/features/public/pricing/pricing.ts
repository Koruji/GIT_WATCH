import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PLANS } from '../../../core/data/plans';

/** Page Tarifs : trois plans, appel à l'action vers l'inscription avec le plan pré-sélectionné. */
@Component({
  selector: 'app-pricing',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pricing.html',
  styleUrl: './pricing.scss',
})
export class Pricing {
  protected readonly plans = PLANS;
}
