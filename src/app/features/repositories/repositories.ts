import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { WebhookStatus } from '../../core/models/git-event.model';
import { WebhookSetup } from '../../core/services/gateway.service';
import { EventsService } from '../../core/services/events.service';
import { ToastService } from '../../core/services/toast.service';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';
import { Badge, BadgeTone } from '../../shared/ui/badge';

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
  template: `
    <header class="head">
      <div>
        <h1>Dépôts surveillés</h1>
        <p class="sub">Choisissez les dépôts dont les événements sont analysés.</p>
      </div>
      <button type="button" class="btn primary" (click)="openForm()" [disabled]="formOpen()">
        + Ajouter un dépôt
      </button>
    </header>

    @if (formOpen()) {
      <form class="card panel" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h2>Ajouter un dépôt</h2>
        @if (formError(); as message) {
          <p class="alert" role="alert">{{ message }}</p>
        }
        <div class="fields">
          <div class="form-field">
            <label for="fullName">Dépôt (propriétaire/nom)</label>
            <input
              id="fullName"
              class="input"
              formControlName="fullName"
              placeholder="owner/repo"
              autocomplete="off"
              [attr.aria-invalid]="form.controls.fullName.invalid && form.controls.fullName.touched"
              [attr.aria-describedby]="
                form.controls.fullName.invalid && form.controls.fullName.touched
                  ? 'fullName-error'
                  : null
              "
            />
            @if (form.controls.fullName.invalid && form.controls.fullName.touched) {
              <span class="error" id="fullName-error"
                >Format attendu : propriétaire/nom (ex. Koruji/GIT_WATCH).</span
              >
            }
          </div>
          <div class="form-field">
            <label for="defaultBranch">Branche par défaut</label>
            <input
              id="defaultBranch"
              class="input"
              formControlName="defaultBranch"
              placeholder="main"
            />
          </div>
        </div>
        <div class="actions">
          <button type="button" class="btn" (click)="closeForm()" [disabled]="submitting()">
            Annuler
          </button>
          <button type="submit" class="btn primary" [disabled]="submitting()">
            {{ submitting() ? 'Ajout en cours…' : 'Ajouter' }}
          </button>
        </div>
      </form>
    }

    @if (setup(); as webhook) {
      <section class="card panel" aria-labelledby="setup-title">
        <h2 id="setup-title">Dernière étape : configurer le webhook sur GitHub</h2>
        <p class="warn" role="alert">
          Copiez le secret maintenant : il ne sera plus jamais affiché. En cas de perte, il faudra
          supprimer le dépôt puis le recréer.
        </p>
        <p>
          Dans le dépôt GitHub : <strong>Settings › Webhooks › Add webhook</strong>, puis renseignez
          :
        </p>
        <dl class="setup">
          <dt>Payload URL</dt>
          <dd>
            <code>{{ webhook.url }}</code>
          </dd>
          <dt>Content type</dt>
          <dd>
            <code>{{ webhook.contentType }}</code>
          </dd>
          <dt>Secret</dt>
          <dd>
            <code>{{ webhook.secret }}</code>
          </dd>
          <dt>Événements</dt>
          <dd>Push, Pull requests, Branch or tag creation</dd>
        </dl>
        <div class="actions">
          <button type="button" class="btn" (click)="copy(webhook.url, 'url')">
            {{ copied() === 'url' ? 'URL copiée' : "Copier l'URL" }}
          </button>
          <button type="button" class="btn" (click)="copy(webhook.secret, 'secret')">
            {{ copied() === 'secret' ? 'Secret copié' : 'Copier le secret' }}
          </button>
          <button type="button" class="btn primary" (click)="dismissSetup()">
            J'ai configuré le webhook
          </button>
        </div>
      </section>
    }

    @if (svc.error(); as message) {
      <p class="alert" role="alert">{{ message }}</p>
    }

    @if (svc.loading() && svc.repositories().length === 0) {
      <p class="card state" role="status">Chargement des dépôts…</p>
    } @else if (svc.repositories().length === 0) {
      <p class="card state">Aucun dépôt surveillé pour l'instant.</p>
    } @else {
      <div class="card table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Dépôt</th>
              <th scope="col">Branche par défaut</th>
              <th scope="col">Webhook</th>
              <th scope="col">Événements</th>
              <th scope="col">Dernier événement</th>
              <th scope="col">Surveillé</th>
            </tr>
          </thead>
          <tbody>
            @for (repo of svc.repositories(); track repo.id) {
              <tr>
                <th scope="row">{{ repo.fullName }}</th>
                <td>
                  <code>{{ repo.defaultBranch }}</code>
                </td>
                <td>
                  <app-badge [tone]="tones[repo.webhookStatus]">{{
                    labels[repo.webhookStatus]
                  }}</app-badge>
                </td>
                <td>{{ svc.eventCountByRepo().get(repo.id) ?? 0 }}</td>
                <td>{{ svc.lastEventByRepo().get(repo.id) | timeAgo }}</td>
                <td>
                  <label class="switch">
                    <input
                      type="checkbox"
                      [checked]="repo.active"
                      (change)="svc.toggleRepository(repo.id)"
                    />
                    <span class="visually-hidden">Surveiller {{ repo.fullName }}</span>
                  </label>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 1rem;
    }
    h1 {
      font-size: 1.5rem;
    }
    .sub {
      margin: 0.125rem 0 0;
      color: var(--text-muted);
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 1.25rem;
    }
    h2 {
      font-size: 1.0625rem;
    }
    .fields {
      display: grid;
      grid-template-columns: 2fr 1fr;
      gap: 1rem;
    }
    .form-field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .form-field .error {
      font-size: 0.8125rem;
      color: var(--danger-fg);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.5rem;
    }
    .warn {
      margin: 0;
      padding: 0.625rem 0.75rem;
      border-radius: 8px;
      background: var(--warn-bg);
      color: var(--warn-fg);
    }
    .setup {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0.5rem 1rem;
      margin: 0;
    }
    .setup dt {
      color: var(--text-muted);
    }
    .setup dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    .state {
      margin: 0;
      padding: 2rem;
      text-align: center;
      color: var(--text-muted);
    }
    .alert {
      margin: 0;
      padding: 0.625rem 0.75rem;
      border-radius: 8px;
      background: var(--danger-bg);
      color: var(--danger-fg);
    }
    th,
    td {
      padding: 0.75rem 1rem;
      text-align: left;
      border-bottom: 1px solid var(--border);
    }
    thead th {
      font-size: 0.75rem;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    tbody tr:last-child > * {
      border-bottom: 0;
    }
    tbody th {
      font-weight: 600;
    }
    input[type='checkbox'] {
      width: 1.125rem;
      height: 1.125rem;
      accent-color: var(--primary);
    }
  `,
})
export class Repositories {
  protected readonly svc = inject(EventsService);
  private readonly toast = inject(ToastService);
  protected readonly labels = WEBHOOK_LABELS;
  protected readonly tones = WEBHOOK_TONES;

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
      this.setup.set(result.webhook);
      this.closeForm();
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : "Impossible d'ajouter le dépôt.");
    } finally {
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

  /** Efface le secret de la mémoire du composant. */
  protected dismissSetup(): void {
    this.setup.set(null);
    this.copied.set(null);
  }
}
