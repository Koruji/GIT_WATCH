import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';

/** Zone d'affichage des toasts : région `aria-live` annoncée par les lecteurs d'écran. */
@Component({
  selector: 'app-toast-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toasts" role="region" aria-label="Notifications">
      @for (t of toasts.toasts(); track t.id) {
        <div
          class="toast"
          [class]="'toast ' + t.kind"
          [attr.role]="t.kind === 'error' ? 'alert' : 'status'"
        >
          <span>{{ t.message }}</span>
          <button
            type="button"
            class="close"
            aria-label="Fermer la notification"
            (click)="toasts.dismiss(t.id)"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toasts {
      position: fixed;
      right: 1rem;
      bottom: 1rem;
      z-index: 100;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: min(24rem, calc(100vw - 2rem));
    }
    .toast {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 0.875rem;
      border: 1px solid var(--border);
      border-left-width: 4px;
      border-radius: 8px;
      background: var(--surface);
      box-shadow: 0 8px 24px rgba(16, 24, 40, 0.18);
    }
    .toast.error {
      border-left-color: var(--danger-fg);
    }
    .toast.success {
      border-left-color: var(--success-fg);
    }
    .toast.info {
      border-left-color: var(--primary);
    }
    .close {
      flex: none;
      min-width: 2rem;
      min-height: 2rem;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text-muted);
    }
    .close:hover {
      background: var(--surface-2);
    }
  `,
})
export class ToastHost {
  protected readonly toasts = inject(ToastService);
}
