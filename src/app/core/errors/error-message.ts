/** Message affiché quand le service (Supabase, Gateway) est injoignable ou en panne. */
export const SERVER_DOWN_MESSAGE =
  'Le service est momentanément indisponible. Réessayez dans quelques minutes.';

export const OFFLINE_MESSAGE = 'Vous semblez hors ligne. Vérifiez votre connexion internet.';

interface ErrorLike {
  readonly message?: unknown;
  readonly code?: unknown;
  readonly status?: unknown;
}

const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Transforme n'importe quelle erreur (PostgrestError, AuthError, Error, texte…) en message français
 * lisible. `fallback` décrit l'action qui a échoué (« Impossible de charger les dépôts. »).
 * Ne laisse jamais passer un message technique brut (SQL, stack, JSON).
 */
export function toErrorMessage(error: unknown, fallback: string): string {
  if (isOffline()) return OFFLINE_MESSAGE;
  if (error === null || error === undefined) return fallback;

  const e: ErrorLike = typeof error === 'object' ? (error as ErrorLike) : { message: error };
  const message = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : '';
  const status = typeof e.status === 'number' ? e.status : 0;

  // Session expirée / jeton invalide.
  if (
    status === 401 ||
    code === 'PGRST301' ||
    code === 'PGRST303' ||
    /jwt|not authenticated/i.test(message)
  ) {
    return 'Votre session a expiré. Reconnectez-vous.';
  }
  // RLS ou droits SQL insuffisants.
  if (status === 403 || code === '42501' || /row-level security|permission denied/i.test(message)) {
    return "Vous n'avez pas les droits nécessaires pour cette action.";
  }
  // Trop de requêtes.
  if (status === 429 || /rate limit|too many/i.test(message)) {
    return 'Trop de tentatives. Patientez un instant avant de réessayer.';
  }
  // Réseau coupé, serveur en erreur, délai dépassé.
  if (
    status >= 500 ||
    (status === 0 &&
      /failed to fetch|networkerror|network request failed|load failed|timeout|aborted/i.test(
        message,
      ))
  ) {
    return SERVER_DOWN_MESSAGE;
  }
  return fallback;
}
