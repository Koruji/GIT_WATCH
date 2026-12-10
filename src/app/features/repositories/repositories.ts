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

/** Saisie conservée pendant l'aller-retour vers GitHub, qui recharge l'application. */
const DRAFT_KEY = 'gitwatch.repository-draft';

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
  /** true après une autorisation GitHub échouée : on ajoute alors sans webhook automatique. */
  protected readonly manualWebhook = signal(false);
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

  constructor() {
    this.resumeAfterGitHub();
  }

  protected openForm(): void {
    this.formError.set(null);
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.manualWebhook.set(false);
    this.form.reset({ fullName: '', defaultBranch: 'main' });
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.submitting()) return;
    this.submitting.set(true);
    this.formError.set(null);
    // Pour créer le webhook, il faut l'accord de GitHub : on y passe sans le demander à l'utilisateur.
    if (!this.auth.githubHookToken() && !this.manualWebhook()) {
      await this.authorizeThenSubmit();
      return;
    }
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

  /** Part chez GitHub ; l'ajout reprend automatiquement au retour (`resumeAfterGitHub`). */
  private async authorizeThenSubmit(): Promise<void> {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(this.form.getRawValue()));
    try {
      await this.auth.authorizeGitHubHooks('/app/repositories');
    } catch (e) {
      sessionStorage.removeItem(DRAFT_KEY);
      this.fallBackToManual(e instanceof Error ? e.message : '');
      this.submitting.set(false);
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

  /** Au retour de GitHub : termine l'ajout, ou explique l'échec et propose la méthode manuelle. */
  private resumeAfterGitHub(): void {
    const draft = sessionStorage.getItem(DRAFT_KEY);
    if (!draft) return;
    sessionStorage.removeItem(DRAFT_KEY);
    this.form.setValue(JSON.parse(draft) as { fullName: string; defaultBranch: string });
    this.formOpen.set(true);
    if (this.auth.githubHookToken()) {
      void this.submit();
      return;
    }
    // Supabase renvoie la raison dans l'URL (paramètres ou fragment).
    const reason = [window.location.search, window.location.hash]
      .map((part) => new URLSearchParams(part.slice(1)).get('error_description'))
      .find(Boolean);
    this.fallBackToManual(reason ?? '');
  }

  private fallBackToManual(reason: string): void {
    this.manualWebhook.set(true);
    this.formError.set(
      /already linked/i.test(reason)
        ? 'Ce compte GitHub est déjà utilisé par un autre compte GitWatch. Connectez-vous avec « Continuer avec GitHub » pour créer le webhook automatiquement.'
        : "L'accès à GitHub n'a pas abouti" + (reason ? ` : ${reason}` : '.'),
    );
  }

  /** Efface le secret de la mémoire du composant. */
  protected dismissSetup(): void {
    this.setup.set(null);
    this.copied.set(null);
  }
}
