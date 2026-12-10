import { ErrorHandler, Injectable, inject } from '@angular/core';
import { ToastService } from '../services/toast.service';

/**
 * Dernier filet de sécurité : toute erreur non gérée (exception de composant, promesse rejetée)
 * est journalisée et signalée à l'utilisateur au lieu d'échouer silencieusement.
 */
@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private readonly toast = inject(ToastService);

  handleError(error: unknown): void {
    console.error(error);
    this.toast.error(
      'Une erreur inattendue est survenue. Rechargez la page si le problème persiste.',
    );
  }
}
