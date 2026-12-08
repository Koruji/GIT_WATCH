import { Injectable, signal } from '@angular/core';

export type ToastKind = 'error' | 'success' | 'info';

export interface Toast {
  readonly id: number;
  readonly kind: ToastKind;
  readonly message: string;
}

/** Durée d'affichage (ms). Les erreurs restent plus longtemps ; l'utilisateur peut toujours les fermer. */
const DURATION: Record<ToastKind, number> = { error: 10_000, success: 4_000, info: 6_000 };
const MAX_VISIBLE = 4;

/** Messages transitoires (échec d'une action, confirmation). Les erreurs de chargement restent en ligne. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly _toasts = signal<readonly Toast[]>([]);
  private nextId = 1;

  readonly toasts = this._toasts.asReadonly();

  error(message: string): void {
    this.show('error', message);
  }

  success(message: string): void {
    this.show('success', message);
  }

  info(message: string): void {
    this.show('info', message);
  }

  dismiss(id: number): void {
    this._toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private show(kind: ToastKind, message: string): void {
    // Évite d'empiler le même message (ex. échecs répétés d'une requête réseau).
    if (this._toasts().some((t) => t.kind === kind && t.message === message)) return;
    const id = this.nextId++;
    this._toasts.update((list) => [...list, { id, kind, message }].slice(-MAX_VISIBLE));
    setTimeout(() => this.dismiss(id), DURATION[kind]);
  }
}
