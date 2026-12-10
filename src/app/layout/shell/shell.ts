import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { EventsService } from '../../core/services/events.service';
import { InvitationBanner } from '../invitation-banner/invitation-banner';

/** Layout applicatif : barre latérale (tenant, navigation, utilisateur) et zone de contenu. */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, InvitationBanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly events = inject(EventsService);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  /** Lien d'évitement : déplace le focus sur le contenu (un simple #ancre ne le fait pas avec le routeur). */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  /** Après un changement de page, place le focus sur le contenu : les lecteurs d'écran annoncent la nouvelle page. */
  protected focusMain(): void {
    this.main().nativeElement.focus({ preventScroll: true });
  }

  protected switchWorkspace(tenantId: string): void {
    this.events.select(null);
    this.auth.switchWorkspace(tenantId);
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }
}
