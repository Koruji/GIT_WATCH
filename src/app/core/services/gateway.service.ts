import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SupabaseService } from './supabase.service';

/** Instructions à recopier dans GitHub (Settings › Webhooks). Le secret n'est affiché qu'une fois. */
export interface WebhookSetup {
  readonly url: string;
  readonly secret: string;
  readonly contentType: string;
  readonly events: readonly string[];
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

const UNAVAILABLE_MESSAGE = 'Le service est momentanément indisponible. Réessayez dans quelques minutes.';

/** Appels à la Gateway (écritures que la RLS interdit au client), authentifiés par le JWT Supabase. */
@Injectable({ providedIn: 'root' })
export class GatewayService {
  private readonly supabase = inject(SupabaseService).client;

  /** `POST /repositories` : l'erreur levée porte le message français renvoyé par la Gateway. */
  async addRepository(fullName: string, defaultBranch?: string): Promise<AddRepositoryResult> {
    const { data } = await this.supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Session expirée : reconnectez-vous.');

    const body: { fullName: string; defaultBranch?: string } = { fullName: fullName.trim() };
    if (defaultBranch?.trim()) body.defaultBranch = defaultBranch.trim();

    let response: Response;
    try {
      response = await fetch(`${environment.gatewayUrl}/repositories`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        // Un service gratuit peut mettre du temps à se réveiller.
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new Error(UNAVAILABLE_MESSAGE);
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = (payload as { message?: unknown } | null)?.message;
      throw new Error(
        typeof message === 'string' && response.status < 500 ? message : UNAVAILABLE_MESSAGE,
      );
    }
    return payload as AddRepositoryResult;
  }
}
