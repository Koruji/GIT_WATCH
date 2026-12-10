import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { WebhookStatus } from '../../core/models/git-event.model';
import { canManage } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { WebhookSetup } from '../../core/services/gateway.service';
import { EventsService } from '../../core/services/events.service';
import { ToastService } from '../../core/services/toast.service';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';

const WEBHOOK_LABELS: Record<WebhookStatus, string> = {
  ok: 'Webhook actif',
  error: 'Webhook en erreur',
  pending: 'En cours de configuration',
};

const WEBHOOK_TONES: Record<WebhookStatus, BadgeTone> = {
  ok: 'ok',
  error: 'critical',
  pending: 'warn',
};

/** Gestion des dépôts surveillés par le tenant. */
@Component({
  selector: 'app-repositories',
  imports: [Badge, TimeAgoPipe, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './repositories.html',
  styleUrl: './repositories.scss',
})
export class Repositories {
  protected readonly svc = inject(EventsService);
  private readonly toast = inject(ToastService);
  protected readonly labels = WEBHOOK_LABELS;
  protected readonly tones = WEBHOOK_TONES;
  private readonly auth = inject(AuthService);
  protected readonly githubAuthorized = computed(() => this.auth.githubHookToken() !== null);
  /** Seuls les admins ajoutent un dépôt ou changent sa surveillance. */
  protected readonly manager = computed(() => canManage(this.auth.user()?.role));

  private readonly fb = inject(FormBuilder);
  protected readonly form = this.fb.nonNullable.group({
    fullName: [
      '',
      [Validators.required, Validators.pattern(/^\s*[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\s*$/)],
    ],
    defaultBranch: ['main'],
  });
  protected readonly formOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly setup = signal<WebhookSetup | null>(null);
  protected readonly copied = signal<'url' | 'secret' | null>(null);

  protected openForm(): void {
    this.formError.set(null);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.form.reset({ fullName: '', defaultBranch: 'main' });
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.submitting()) return;
    this.submitting.set(true);
    this.formError.set(null);
    try {
      const { fullName, defaultBranch } = this.form.getRawValue();
      const result = await this.svc.addRepository(fullName, defaultBranch);
      if (result.webhook.created) {
        this.setup.set(null);
        this.toast.success('Dépôt ajouté et webhook créé sur GitHub.');
      } else {
        this.setup.set(result.webhook);
      }
      this.closeForm();
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : "Impossible d'ajouter le dépôt.");
    } finally {
      this.submitting.set(false);
    }
  }

  protected async authorizeGitHub(): Promise<void> {
    this.formError.set(null);
    try {
      await this.auth.authorizeGitHubHooks('/app/repositories');
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : 'Autorisation GitHub impossible.');
    }
  }

  protected async copy(text: string, what: 'url' | 'secret'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(what);
    } catch {
      this.toast.error('Copie impossible : sélectionnez le texte et copiez-le manuellement.');
    }
  }

  /** Efface le secret de la mémoire du composant. */
  protected dismissSetup(): void {
    this.setup.set(null);
    this.copied.set(null);
  }
}
