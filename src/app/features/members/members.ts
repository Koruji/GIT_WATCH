import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ROLE_LABELS, canManage } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { Member, MembersService, PendingInvitation } from '../../core/services/members.service';
import { ToastService } from '../../core/services/toast.service';
import { Badge } from '../../shared/ui/badge/badge';

/** Membres de l'espace affiché. Les admins invitent et retirent ; les membres consultent. */
@Component({
  selector: 'app-members',
  imports: [Badge, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members.html',
  styleUrl: './members.scss',
})
export class Members {
  protected readonly auth = inject(AuthService);
  private readonly svc = inject(MembersService);
  private readonly toast = inject(ToastService);
  protected readonly roles = ROLE_LABELS;

  private readonly tenantId = computed(() => this.auth.user()?.tenantId ?? '');
  protected readonly manager = computed(() => canManage(this.auth.user()?.role));

  protected readonly members = signal<readonly Member[]>([]);
  protected readonly pending = signal<readonly PendingInvitation[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly invited = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  constructor() {
    effect(() => {
      this.tenantId();
      this.manager();
      untracked(() => {
        this.members.set([]);
        this.pending.set([]);
        this.formError.set(null);
        this.invited.set(null);
        void this.load();
      });
    });
  }

  protected async load(): Promise<void> {
    const tenantId = this.tenantId();
    if (!tenantId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [members, pending] = await Promise.all([
        this.svc.listMembers(tenantId),
        this.manager() ? this.svc.listPending(tenantId) : Promise.resolve([]),
      ]);
      if (tenantId !== this.tenantId()) return; // espace changé entre-temps
      this.members.set(members);
      this.pending.set(pending);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Impossible de charger les membres.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async invite(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.submitting()) return;
    const email = this.form.getRawValue().email.trim().toLowerCase();
    this.formError.set(null);
    this.invited.set(null);
    if (this.members().some((m) => m.email.toLowerCase() === email)) {
      this.formError.set('Cette personne est déjà membre.');
      return;
    }
    this.submitting.set(true);
    try {
      await this.svc.invite(this.tenantId(), email);
      this.form.reset();
      this.invited.set(email);
      await this.load();
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : "Impossible d'envoyer l'invitation.");
    } finally {
      this.submitting.set(false);
    }
  }

  protected async cancel(invitation: PendingInvitation): Promise<void> {
    await this.run(() => this.svc.cancelInvitation(invitation.id));
  }

  protected async remove(member: Member): Promise<void> {
    if (!window.confirm(`Retirer ${member.displayName} de cet espace ?`)) return;
    await this.run(() => this.svc.removeMember(this.tenantId(), member.userId));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
      await this.load();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'Action impossible.');
    }
  }
}
