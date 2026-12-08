import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withInMemoryScrolling, withNavigationErrorHandler } from '@angular/router';
import { GlobalErrorHandler } from './core/errors/global-error-handler';
import { navigationErrorHandler } from './core/errors/navigation-error-handler';
import { SettingsService } from './core/services/settings.service';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideRouter(
      routes,
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
      // Chargement d'une page impossible (réseau coupé, nouvelle version déployée…) : on prévient l'utilisateur.
      withNavigationErrorHandler(navigationErrorHandler),
    ),
    // Applique le thème dès le démarrage, y compris sur la page de connexion.
    provideAppInitializer(() => {
      inject(SettingsService);
    }),
  ],
};
