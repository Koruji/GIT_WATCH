import { Injectable, computed, inject, signal } from '@angular/core';
import { Session, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { User, UserRole, Workspace } from '../models/user.model';
import { SERVER_DOWN_MESSAGE, toErrorMessage } from '../errors/error-message';
import { SupabaseService } from './supabase.service';

/** Résultat de l'inscription : `needsEmailConfirmation` si Supabase exige la confirmation d'e-mail. */
export interface SignUpResult {
  readonly needsEmailConfirmation: boolean;
}

/** Droit GitHub minimal pour créer un webhook sur un dépôt. */
const HOOK_SCOPE = 'write:repo_hook';
/** `sessionStorage` : autorisation demandée (id utilisateur), puis jeton obtenu au retour de GitHub. */
const HOOK_REQUEST_KEY = 'gitwatch.github-hook-request';
const HOOK_TOKEN_KEY = 'gitwatch.github-hook-token';

interface HookToken {
  readonly userId: string;
  readonly token: string;
}

interface MembershipRow {
  readonly role: UserRole;
  readonly tenants: { readonly id: string; readonly name: string } | null;
}

/** Authentification via Supabase Auth ; profil, tenant et rôle lus par la RLS. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly _user = signal<User | null>(null);
  private readonly _profileError = signal<string | null>(null);
  private readonly _workspaces = signal<readonly Workspace[]>([]);
  private readonly _hookToken = signal<HookToken | null>(this.readHookToken());

  readonly user = this._user.asReadonly();
  /** Erreur de lecture du profil / de l'espace de travail après connexion (affichée dans l'application). */
  readonly profileError = this._profileError.asReadonly();
  /** Tous les espaces de l'utilisateur (le sien et ceux qu'il a rejoints). */
  readonly workspaces = this._workspaces.asReadonly();
  /** Jeton GitHub autorisant la création de webhooks, s'il a été accordé pendant cette session. */
  readonly githubHookToken = computed(() => {
    const hook = this._hookToken();
    return hook && hook.userId === this._user()?.id ? hook.token : null;
  });
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly initials = computed(() => {
    const name = this._user()?.displayName ?? '';
    return (
      name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('') || '?'
    );
  });

  /** Promesse résolue une fois la session restaurée (utilisée par les guards). */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.init();
  }

  private async init(): Promise<void> {
    const { data } = await this.supabase.auth.getSession();
    await this.applySession(data.session);
    // Ne pas appeler d'API Supabase de façon synchrone dans ce callback (risque d'interblocage) :
    // on diffère le traitement.
    this.supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return;
      setTimeout(() => void this.applySession(session), 0);
    });
  }

  async login(email: string, password: string): Promise<void> {
    const { error } = await this.supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw new Error(
        this.isServerDown(error) ? SERVER_DOWN_MESSAGE : 'Email ou mot de passe incorrect.',
      );
    }
    await this.syncUser();
  }

  /**
   * Un compte = un tenant : le trigger `handle_new_user` lit `display_name` et `workspace_name`.
   * Sans session retournée, la confirmation d'e-mail est requise.
   */
  async signUp(input: {
    email: string;
    password: string;
    displayName: string;
    workspaceName: string;
  }): Promise<SignUpResult> {
    const { data, error } = await this.supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { display_name: input.displayName, workspace_name: input.workspaceName },
        emailRedirectTo: window.location.origin + '/login',
      },
    });
    if (error) {
      throw new Error(
        this.isServerDown(error) ? SERVER_DOWN_MESSAGE : this.signUpMessage(error.message),
      );
    }
    if (!data.session) return { needsEmailConfirmation: true };
    await this.syncUser();
    return { needsEmailConfirmation: false };
  }

  /**
   * Connexion / inscription avec un compte GitHub. Redirige hors de l'application.
   * On récupère l'URL OAuth sans rediriger, puis on vérifie que Supabase répond : sinon le navigateur
   * afficherait la page d'erreur brute (HTML) du serveur.
   */
  async signInWithGitHub(): Promise<void> {
    if (!(await this.isBackendReachable())) throw new Error(SERVER_DOWN_MESSAGE);
    const { data, error } = await this.supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: window.location.origin + '/app', skipBrowserRedirect: true },
    });
    if (error || !data.url) {
      throw new Error(
        this.isServerDown(error)
          ? SERVER_DOWN_MESSAGE
          : 'Connexion GitHub impossible : ' + (error?.message ?? ''),
      );
    }
    window.location.assign(data.url);
  }

  /**
   * Demande à GitHub le droit de créer des webhooks, puis revient sur `returnPath`.
   * Un compte créé par e-mail relie d'abord son compte GitHub.
   */
  async authorizeGitHubHooks(returnPath: string): Promise<void> {
    const userId = this._user()?.id;
    if (!userId) throw new Error('Session expirée.');
    if (!(await this.isBackendReachable())) throw new Error(SERVER_DOWN_MESSAGE);
    const { data: session } = await this.supabase.auth.getSession();
    const providers = session.session?.user.app_metadata['providers'] as string[] | undefined;
    const credentials = {
      provider: 'github' as const,
      options: {
        scopes: HOOK_SCOPE,
        redirectTo: window.location.origin + returnPath,
        skipBrowserRedirect: true,
      },
    };
    const { data, error } = providers?.includes('github')
      ? await this.supabase.auth.signInWithOAuth(credentials)
      : await this.supabase.auth.linkIdentity(credentials);
    if (error || !data.url) {
      throw new Error('Autorisation GitHub impossible : ' + (error?.message ?? ''));
    }
    sessionStorage.setItem(HOOK_REQUEST_KEY, userId);
    window.location.assign(data.url);
  }

  /** Oublie le jeton GitHub (déconnexion, ou jeton refusé). */
  forgetGitHubHookToken(): void {
    sessionStorage.removeItem(HOOK_TOKEN_KEY);
    sessionStorage.removeItem(HOOK_REQUEST_KEY);
    this._hookToken.set(null);
  }

  /** Renomme l'espace de travail (admins et propriétaires, colonne `name` uniquement). */
  async updateWorkspaceName(name: string): Promise<void> {
    const tenantId = this._user()?.tenantId;
    if (!tenantId) throw new Error('Espace de travail introuvable.');
    const { data, error } = await this.supabase
      .from('tenants')
      .update({ name })
      .eq('id', tenantId)
      .select('id');
    if (error || data.length === 0)
      throw new Error("Vous n'avez pas le droit de renommer cet espace.");
    await this.syncUser();
  }

  /** Affiche un autre espace de travail ; le choix est mémorisé sur cet appareil. */
  switchWorkspace(tenantId: string): void {
    const user = this._user();
    const workspace = this._workspaces().find((w) => w.id === tenantId);
    if (!user || !workspace) return;
    localStorage.setItem(this.workspaceKey(user.id), tenantId);
    this._user.set({
      ...user,
      role: workspace.role,
      tenantId: workspace.id,
      tenantName: workspace.name,
    });
  }

  async logout(): Promise<void> {
    // Révocation côté serveur ; si elle échoue (réseau), on oublie au moins la session locale :
    // l'utilisateur doit toujours pouvoir se déconnecter.
    const result = await this.supabase.auth
      .signOut()
      .catch(() => ({ error: new Error('signOut') }));
    if (result.error) await this.supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    this.forgetGitHubHookToken();
    this._user.set(null);
    this._workspaces.set([]);
    this._profileError.set(null);
  }

  /** Relit le profil et l'espace de travail (bouton « Réessayer » après une erreur de chargement). */
  async refresh(): Promise<void> {
    await this.syncUser();
  }

  /** Seul `display_name` est modifiable (droit `update` limité à cette colonne). */
  async updateProfile(patch: Pick<User, 'displayName' | 'email'>): Promise<void> {
    const current = this._user();
    if (!current) return;
    if (patch.displayName !== current.displayName) {
      const { error } = await this.supabase
        .from('profiles')
        .update({ display_name: patch.displayName })
        .eq('id', current.id);
      if (error) throw new Error('Impossible de mettre à jour le profil.');
    }
    if (patch.email !== current.email) {
      const { error } = await this.supabase.auth.updateUser({ email: patch.email });
      if (error) throw new Error(error.message);
    }
    await this.syncUser();
  }

  /** Vérifie l'ancien mot de passe en se reconnectant, puis applique le nouveau. */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const email = this._user()?.email;
    if (!email) throw new Error('Session expirée.');
    if (newPassword === currentPassword) {
      throw new Error("Le nouveau mot de passe doit être différent de l'actuel.");
    }
    const check = await this.supabase.auth.signInWithPassword({ email, password: currentPassword });
    if (check.error) throw new Error('Mot de passe actuel incorrect.');
    const { error } = await this.supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
  }

  private async syncUser(): Promise<void> {
    const { data } = await this.supabase.auth.getSession();
    await this.applySession(data.session);
  }

  private async applySession(session: Session | null): Promise<void> {
    if (!session) {
      this._user.set(null);
      this._workspaces.set([]);
      this._profileError.set(null);
      return;
    }
    this.captureHookToken(session);
    const [profile, membership] = await Promise.all([
      this.supabase.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle(),
      this.supabase
        .from('tenant_members')
        .select('role, tenants(id, name)')
        .eq('user_id', session.user.id)
        .returns<MembershipRow[]>(),
    ]);
    const workspaces = (membership.data ?? [])
      .flatMap((m) => (m.tenants ? [{ ...m.tenants, role: m.role }] : []))
      .sort((a, b) => a.name.localeCompare(b.name));
    // Espace mémorisé ; à défaut (ou si l'accès a été retiré), le sien.
    const stored = localStorage.getItem(this.workspaceKey(session.user.id));
    const current =
      workspaces.find((w) => w.id === stored) ??
      workspaces.find((w) => w.role === 'owner') ??
      workspaces[0];
    const failure = profile.error ?? membership.error;
    this._profileError.set(
      failure
        ? toErrorMessage(failure, 'Impossible de charger votre profil et votre espace de travail.')
        : !current
          ? "Aucun espace de travail n'est associé à votre compte. Contactez le support."
          : null,
    );
    this._workspaces.set(workspaces);
    this._user.set({
      id: session.user.id,
      email: session.user.email ?? '',
      displayName: profile.data?.display_name ?? session.user.email ?? 'Utilisateur',
      role: current?.role ?? 'member',
      tenantId: current?.id ?? '',
      tenantName: current?.name ?? '',
      hasPassword:
        (session.user.app_metadata['providers'] as string[] | undefined)?.includes('email') ??
        false,
      createdAt: session.user.created_at,
    });
  }

  /**
   * Au retour de GitHub, Supabase fournit le jeton une seule fois (`provider_token`). On ne le garde
   * que si l'autorisation a été demandée par ce même utilisateur : une simple connexion GitHub
   * fournit un jeton qui n'a pas le droit de créer des webhooks.
   */
  private captureHookToken(session: Session): void {
    if (!session.provider_token) return;
    if (sessionStorage.getItem(HOOK_REQUEST_KEY) !== session.user.id) return;
    const hook = { userId: session.user.id, token: session.provider_token };
    sessionStorage.removeItem(HOOK_REQUEST_KEY);
    sessionStorage.setItem(HOOK_TOKEN_KEY, JSON.stringify(hook));
    this._hookToken.set(hook);
  }

  private readHookToken(): HookToken | null {
    const raw = sessionStorage.getItem(HOOK_TOKEN_KEY);
    return raw ? (JSON.parse(raw) as HookToken) : null;
  }

  private workspaceKey(userId: string): string {
    return `gitwatch.workspace.${userId}`;
  }

  /** Sonde l'endpoint de santé de Supabase Auth (réponse 2xx attendue, délai max 5 s). */
  private async isBackendReachable(): Promise<boolean> {
    try {
      const response = await fetch(`${environment.supabaseUrl}/auth/v1/health`, {
        headers: { apikey: environment.supabaseKey },
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /** Erreur réseau ou serveur (5xx) plutôt qu'une erreur de saisie de l'utilisateur. */
  private isServerDown(error: { status?: number } | null): boolean {
    return !!error && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500);
  }

  private signUpMessage(message: string): string {
    return /already registered/i.test(message)
      ? 'Un compte existe déjà avec cet email.'
      : 'Inscription impossible : ' + message;
  }
}
