import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MembersService, ReceivedInvitation } from '../../core/services/members.service';
import { ToastService } from '../../core/services/toast.service';

/** Invitations reçues, à accepter ou refuser. N'affiche rien s'il n'y en a pas. */
@Component({
  selector: 'app-invitation-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invitation-banner.html',
  styleUrl: './invitation-banner.scss',
})
export class InvitationBanner {
  protected readonly svc = inject(MembersService);
  private readonly toast = inject(ToastService);
  protected readonly busy = signal(false);

  constructor() {
    void this.svc.loadReceived();
  }

  protected async accept(invitation: ReceivedInvitation): Promise<void> {
    await this.run(() => this.svc.accept(invitation));
  }

  protected async decline(invitation: ReceivedInvitation): Promise<void> {
    await this.run(() => this.svc.decline(invitation.id));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'Action impossible.');
    } finally {
      this.busy.set(false);
    }
  }
}
