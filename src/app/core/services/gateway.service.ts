import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SERVER_DOWN_MESSAGE } from '../errors/error-message';
import { SupabaseService } from './supabase.service';

/** Instructions à recopier dans GitHub (Settings › Webhooks). Le secret n'est affiché qu'une fois. */
export interface WebhookSetup {
  readonly url: string;
  readonly secret: string;
  readonly contentType: string;
  readonly events: readonly string[];
  /** true si la Gateway a créé le webhook sur GitHub : aucune manipulation à faire. */
  readonly created?: boolean;
  /** Raison de l'échec de la création automatique, en français. */
  readonly error?: string;
}

export interface CreatedRepository {
  readonly id: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly webhookStatus: 'ok' | 'error' | 'pending';
}

export interface AddRepositoryResult {
  readonly repository: CreatedRepository;
  readonly webhook: WebhookSetup;
}

/** Appels à la Gateway (écritures que la RLS interdit au client), authentifiés par le JWT Supabase. */
@Injectable({ providedIn: 'root' })
export class GatewayService {
  private readonly supabase = inject(SupabaseService).client;

  /** `POST /repositories` : l'erreur levée porte le message français renvoyé par la Gateway. */
  async addRepository(
    fullName: string,
    defaultBranch?: string,
    tenantId?: string,
    githubToken?: string,
  ): Promise<AddRepositoryResult> {
    const body: {
      fullName: string;
      defaultBranch?: string;
      tenantId?: string;
      githubToken?: string;
    } = { fullName: fullName.trim() };
    if (defaultBranch?.trim()) body.defaultBranch = defaultBranch.trim();
    if (tenantId) body.tenantId = tenantId;
    if (githubToken) body.githubToken = githubToken;
    return this.post<AddRepositoryResult>('/repositories', body);
  }

  /** `POST /events/:id/retry` : remet l'analyse en file (202). Réservé aux événements en échec. */
  async retryEvent(eventId: string): Promise<void> {
    await this.post<unknown>(`/events/${encodeURIComponent(eventId)}/retry`);
  }

  private async post<T>(path: string, body?: unknown): Promise<T> {
    const { data } = await this.supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Session expirée : reconnectez-vous.');

    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(`${environment.gatewayUrl}${path}`, {
        method: 'POST',
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        // Un service gratuit peut mettre du temps à se réveiller.
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new Error(SERVER_DOWN_MESSAGE);
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = (payload as { message?: unknown } | null)?.message;
      throw new Error(this.messageFor(response.status, message));
    }
    return payload as T;
  }

  /** Message de la Gateway pour une erreur de saisie (4xx) ; message générique pour tout le reste. */
  private messageFor(status: number, message: unknown): string {
    if (status === 401) return 'Votre session a expiré. Reconnectez-vous.';
    if (status < 500 && typeof message === 'string' && message) return message;
    if (status === 429) return 'Trop de tentatives. Patientez un instant avant de réessayer.';
    return SERVER_DOWN_MESSAGE;
  }
}
