import { Injectable, inject, signal } from '@angular/core';
import { toErrorMessage } from '../errors/error-message';
import { UserRole } from '../models/user.model';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

export interface Member {
  readonly userId: string;
  readonly displayName: string;
  readonly email: string;
  readonly role: UserRole;
}

/** Invitation envoyée par l'espace affiché, pas encore acceptée. */
export interface PendingInvitation {
  readonly id: string;
  readonly email: string;
}

/** Invitation reçue par l'utilisateur connecté. */
export interface ReceivedInvitation {
  readonly id: string;
  readonly tenantId: string;
  readonly tenantName: string;
  readonly invitedBy: string | null;
}

interface MemberRow {
  readonly user_id: string;
  readonly display_name: string;
  readonly email: string;
  readonly role: UserRole;
}

interface ReceivedRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly invited_by_name: string | null;
}

/** Membres d'un espace et invitations. Les droits sont vérifiés par la base (RLS et fonctions SQL). */
@Injectable({ providedIn: 'root' })
export class MembersService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private readonly _received = signal<readonly ReceivedInvitation[]>([]);

  readonly received = this._received.asReadonly();

  async listMembers(tenantId: string): Promise<readonly Member[]> {
    const { data, error } = await this.supabase.rpc('list_workspace_members', {
      p_tenant_id: tenantId,
    });
    if (error) throw new Error(toErrorMessage(error, 'Impossible de charger les membres.'));
    return (data as MemberRow[]).map((m) => ({
      userId: m.user_id,
      displayName: m.display_name,
      email: m.email,
      role: m.role,
    }));
  }

  async listPending(tenantId: string): Promise<readonly PendingInvitation[]> {
    const { data, error } = await this.supabase
      .from('tenant_invitations')
      .select('id, email')
      .eq('tenant_id', tenantId)
      .order('created_at');
    if (error) throw new Error(toErrorMessage(error, 'Impossible de charger les invitations.'));
    return data as PendingInvitation[];
  }

  async invite(tenantId: string, email: string): Promise<void> {
    const { error } = await this.supabase
      .from('tenant_invitations')
      .insert({ tenant_id: tenantId, email: email.trim().toLowerCase() });
    if (!error) return;
    // 23505 : contrainte d'unicité (espace, e-mail).
    throw new Error(
      error.code === '23505'
        ? 'Cette personne est déjà invitée.'
        : toErrorMessage(error, "Impossible d'envoyer l'invitation."),
    );
  }

  async cancelInvitation(id: string): Promise<void> {
    const { error } = await this.supabase.from('tenant_invitations').delete().eq('id', id);
    if (error) throw new Error(toErrorMessage(error, "Impossible d'annuler l'invitation."));
  }

  async removeMember(tenantId: string, userId: string): Promise<void> {
    const { error } = await this.supabase.rpc('remove_workspace_member', {
      p_tenant_id: tenantId,
      p_user_id: userId,
    });
    if (error) throw new Error(toErrorMessage(error, 'Impossible de retirer ce membre.'));
  }

  /** Silencieux en cas d'échec : le bandeau d'invitation ne doit pas gêner le reste de l'application. */
  async loadReceived(): Promise<void> {
    const { data, error } = await this.supabase.rpc('my_invitations');
    if (error) return;
    this._received.set(
      ((data ?? []) as ReceivedRow[]).map((i) => ({
        id: i.id,
        tenantId: i.tenant_id,
        tenantName: i.tenant_name,
        invitedBy: i.invited_by_name,
      })),
    );
  }

  /** Rejoint l'espace puis l'affiche. */
  async accept(invitation: ReceivedInvitation): Promise<void> {
    const { error } = await this.supabase.rpc('accept_invitation', {
      p_invitation_id: invitation.id,
    });
    if (error) throw new Error(toErrorMessage(error, "Impossible d'accepter l'invitation."));
    await this.auth.refresh();
    this.auth.switchWorkspace(invitation.tenantId);
    await this.loadReceived();
  }

  async decline(id: string): Promise<void> {
    const { error } = await this.supabase.rpc('decline_invitation', { p_invitation_id: id });
    if (error) throw new Error(toErrorMessage(error, "Impossible de refuser l'invitation."));
    await this.loadReceived();
  }
}
