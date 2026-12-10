import { inject } from '@angular/core';
import { NavigationError } from '@angular/router';
import { ToastService } from '../services/toast.service';

/** Échec de chargement d'une page (réseau coupé, nouvelle version déployée…) : on prévient l'utilisateur. */
export function navigationErrorHandler(error: NavigationError): void {
  console.error(error.error);
  inject(ToastService).error(
    'Impossible de charger cette page. Vérifiez votre connexion puis réessayez.',
  );
}
