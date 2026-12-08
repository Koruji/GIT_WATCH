import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Page affichée pour une URL inconnue (au lieu d'une redirection silencieuse). */
@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wrap">
      <p class="code" aria-hidden="true">404</p>
      <h1>Page introuvable</h1>
      <p>L'adresse demandée n'existe pas ou a été déplacée.</p>
      <a class="btn primary" routerLink="/">Retour à l'accueil</a>
    </section>
  `,
  styles: `
    .wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      padding: 5rem 1rem;
      text-align: center;
    }
    .code {
      margin: 0;
      font-size: 4rem;
      font-weight: 800;
      color: var(--primary-text);
    }
    p {
      margin: 0;
      color: var(--text-muted);
    }
  `,
})
export class NotFound {}
