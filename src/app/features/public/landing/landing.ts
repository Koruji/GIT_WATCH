import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Badge, BadgeTone } from '../../../shared/ui/badge/badge';

interface PreviewRow {
  readonly icon: string;
  readonly title: string;
  readonly meta: string;
  readonly category: string;
  readonly categoryTone: BadgeTone;
  readonly urgency: string;
  readonly urgencyTone: BadgeTone;
}

interface Feature {
  readonly icon: string;
  readonly title: string;
  readonly text: string;
}

interface Step {
  readonly title: string;
  readonly text: string;
}

/** Page d'accueil publique : promesse, aperçu du produit, fonctionnalités, fonctionnement. */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class Landing {
  protected readonly preview: readonly PreviewRow[] = [
    {
      icon: '⬆',
      title: 'fix(auth): refuse les JWT expirés',
      meta: 'acme/api-gateway · main · il y a 4 minutes',
      category: 'Bug',
      categoryTone: 'bug',
      urgency: 'Critique',
      urgencyTone: 'critical',
    },
    {
      icon: '⇄',
      title: 'feat: export CSV des livraisons',
      meta: 'acme/web-dashboard · feat/export-csv · il y a 22 minutes',
      category: 'Feature',
      categoryTone: 'feature',
      urgency: 'Moyenne',
      urgencyTone: 'medium',
    },
    {
      icon: '⑂',
      title: 'Branche créée : hotfix/kafka-timeout',
      meta: 'acme/vehicle-sync · il y a 35 minutes',
      category: 'Bug',
      categoryTone: 'bug',
      urgency: 'Haute',
      urgencyTone: 'high',
    },
  ];

  protected readonly features: readonly Feature[] = [
    {
      icon: '⬆',
      title: 'Tous les événements Git',
      text: 'Push, pull requests et créations de branches sont captés automatiquement via les webhooks GitHub.',
    },
    {
      icon: '✦',
      title: 'Analyse par IA',
      text: "Chaque événement reçoit une catégorie, un niveau d'urgence, des labels proposés et un résumé clair.",
    },
    {
      icon: '▦',
      title: 'Dashboard en temps réel',
      text: 'Filtrez par dépôt, catégorie ou urgence, suivez ce qui est lu ou non et repérez les priorités.',
    },
    {
      icon: '⛨',
      title: 'Un espace isolé par client',
      text: 'Chaque compte dispose de son propre espace de travail : vos données ne sont jamais mélangées.',
    },
  ];

  protected readonly steps: readonly Step[] = [
    {
      title: 'Connectez vos dépôts',
      text: 'Choisissez les dépôts GitHub à surveiller. Un webhook est configuré pour vous.',
    },
    {
      title: "L'IA analyse chaque événement",
      text: 'Nos workflows classent le changement, évaluent son urgence et en rédigent un résumé.',
    },
    {
      title: 'Suivez tout au même endroit',
      text: "Le tableau de bord se met à jour en direct et vous alerte quand quelque chose d'important arrive.",
    },
  ];
}
