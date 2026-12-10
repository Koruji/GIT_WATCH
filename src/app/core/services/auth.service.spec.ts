import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, provideFakeSupabase } from '../../../testing/fake-supabase';
import { SERVER_DOWN_MESSAGE } from '../errors/error-message';
import { AuthService } from './auth.service';

const SESSION = {
  user: {
    id: 'u1',
    email: 'ada@example.com',
    created_at: '2026-01-01T00:00:00Z',
    app_metadata: { providers: ['email'] },
  },
};

describe('AuthService', () => {
  let fake: FakeSupabase;

  const create = async (withSession = false): Promise<AuthService> => {
    if (withSession)
      fake.auth.getSession.mockResolvedValue({ data: { session: SESSION as never }, error: null });
    const service = TestBed.inject(AuthService);
    await service.ready;
    return service;
  };

  beforeEach(() => {
    fake = new FakeSupabase();
    fake.respond('profiles', { data: { display_name: 'Ada Lovelace' } });
    fake.respond('tenant_members', {
      data: [{ role: 'owner', tenants: { id: 't1', name: 'Acme' } }],
    });
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideFakeSupabase(fake)] });
  });

  it('reste déconnecté sans session', async () => {
    const auth = await create();
    expect(auth.user()).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.initials()).toBe('?');
  });

  it("restaure l'utilisateur, son espace et son rôle depuis la session", async () => {
    const auth = await create(true);
    expect(auth.user()).toMatchObject({
      id: 'u1',
      displayName: 'Ada Lovelace',
      role: 'owner',
      tenantId: 't1',
      tenantName: 'Acme',
      hasPassword: true,
    });
    expect(auth.initials()).toBe('AL');
    expect(auth.profileError()).toBeNull();
  });

  it("signale une erreur quand le profil ou l'espace ne peut pas être lu", async () => {
    fake.respond('tenant_members', { error: { message: 'x', status: 503 } });
    const auth = await create(true);
    expect(auth.profileError()).toBe(SERVER_DOWN_MESSAGE);
    // L'utilisateur reste connecté : il peut réessayer.
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('signale un compte sans espace de travail', async () => {
    fake.respond('tenant_members', { data: [] });
    const auth = await create(true);
    expect(auth.profileError()).toMatch(/Aucun espace de travail/);
  });

  it("refresh() relit le profil et efface l'erreur", async () => {
    fake.respond('tenant_members', { error: { message: 'x', status: 503 } });
    const auth = await create(true);
    fake.respond('tenant_members', {
      data: [{ role: 'admin', tenants: { id: 't1', name: 'Acme' } }],
    });
    await auth.refresh();
    expect(auth.profileError()).toBeNull();
    expect(auth.user()?.role).toBe('admin');
  });

  describe('espaces de travail', () => {
    beforeEach(() => {
      fake.respond('tenant_members', {
        data: [
          { role: 'member', tenants: { id: 't2', name: 'Autre équipe' } },
          { role: 'owner', tenants: { id: 't1', name: 'Mon espace' } },
        ],
      });
    });

    it('affiche son propre espace par défaut', async () => {
      const auth = await create(true);
      expect(auth.workspaces()).toHaveLength(2);
      expect(auth.user()).toMatchObject({ tenantId: 't1', role: 'owner' });
    });

    it('change d’espace avec le rôle correspondant et mémorise le choix', async () => {
      const auth = await create(true);
      auth.switchWorkspace('t2');
      expect(auth.user()).toMatchObject({
        tenantId: 't2',
        tenantName: 'Autre équipe',
        role: 'member',
      });
      await auth.refresh();
      expect(auth.user()?.tenantId).toBe('t2');
    });

    it('ignore un espace dont on n’est pas membre', async () => {
      const auth = await create(true);
      auth.switchWorkspace('inconnu');
      expect(auth.user()?.tenantId).toBe('t1');
    });

    it('revient à son espace quand l’accès mémorisé a été retiré', async () => {
      localStorage.setItem('gitwatch.workspace.u1', 'retiré');
      const auth = await create(true);
      expect(auth.user()?.tenantId).toBe('t1');
    });
  });

  describe('login', () => {
    it('refuse des identifiants incorrects sans révéler le détail', async () => {
      const auth = await create();
      fake.auth.signInWithPassword.mockResolvedValue({
        data: null,
        error: { status: 400, message: 'Invalid login credentials' },
      });
      await expect(auth.login('a@b.fr', 'mauvais-mdp')).rejects.toThrow(
        'Email ou mot de passe incorrect.',
      );
    });

    it("distingue une panne serveur d'une erreur de saisie", async () => {
      const auth = await create();
      fake.auth.signInWithPassword.mockResolvedValue({
        data: null,
        error: { status: 503, message: 'down' },
      });
      await expect(auth.login('a@b.fr', 'motdepasse')).rejects.toThrow(SERVER_DOWN_MESSAGE);
    });

    it("charge l'utilisateur après une connexion réussie", async () => {
      const auth = await create();
      fake.auth.getSession.mockResolvedValue({ data: { session: SESSION as never }, error: null });
      await auth.login('ada@example.com', 'motdepasse');
      expect(auth.user()?.displayName).toBe('Ada Lovelace');
    });
  });

  describe('signUp', () => {
    const input = {
      email: 'ada@example.com',
      password: 'motdepasse',
      displayName: 'Ada',
      workspaceName: 'Acme',
    };

    it("demande la confirmation d'e-mail quand Supabase ne renvoie pas de session", async () => {
      const auth = await create();
      expect(await auth.signUp(input)).toEqual({ needsEmailConfirmation: true });
    });

    it("transmet le nom affiché et le nom de l'espace au trigger", async () => {
      const auth = await create();
      await auth.signUp(input);
      const arg = fake.auth.signUp.mock.calls[0][0] as { options: { data: unknown } };
      expect(arg.options.data).toEqual({ display_name: 'Ada', workspace_name: 'Acme' });
    });

    it('connecte directement quand la confirmation est désactivée', async () => {
      const auth = await create();
      fake.auth.signUp.mockResolvedValue({ data: { session: SESSION }, error: null });
      fake.auth.getSession.mockResolvedValue({ data: { session: SESSION as never }, error: null });
      expect(await auth.signUp(input)).toEqual({ needsEmailConfirmation: false });
      expect(auth.isAuthenticated()).toBe(true);
    });

    it('traduit « compte déjà existant » et les pannes', async () => {
      const auth = await create();
      fake.auth.signUp.mockResolvedValueOnce({
        data: null,
        error: { status: 422, message: 'User already registered' },
      });
      await expect(auth.signUp(input)).rejects.toThrow('Un compte existe déjà avec cet email.');
      fake.auth.signUp.mockResolvedValueOnce({ data: null, error: { status: 500, message: 'x' } });
      await expect(auth.signUp(input)).rejects.toThrow(SERVER_DOWN_MESSAGE);
    });
  });

  describe('changePassword', () => {
    it("exige un mot de passe différent de l'actuel", async () => {
      const auth = await create(true);
      await expect(auth.changePassword('identique1', 'identique1')).rejects.toThrow(/différent/);
      expect(fake.auth.updateUser).not.toHaveBeenCalled();
    });

    it("vérifie l'ancien mot de passe avant de modifier", async () => {
      const auth = await create(true);
      fake.auth.signInWithPassword.mockResolvedValue({ data: null, error: { message: 'bad' } });
      await expect(auth.changePassword('ancien-mdp', 'nouveau-mdp')).rejects.toThrow(
        'Mot de passe actuel incorrect.',
      );
      expect(fake.auth.updateUser).not.toHaveBeenCalled();
    });

    it('applique le nouveau mot de passe', async () => {
      const auth = await create(true);
      await auth.changePassword('ancien-mdp', 'nouveau-mdp');
      expect(fake.auth.updateUser).toHaveBeenCalledWith({ password: 'nouveau-mdp' });
    });

    it('refuse sans session', async () => {
      const auth = await create();
      await expect(auth.changePassword('a', 'b')).rejects.toThrow('Session expirée.');
    });
  });

  describe('signInWithGitHub', () => {
    it("n'ouvre pas la page OAuth quand Supabase est injoignable", async () => {
      const auth = await create();
      const { vi } = await import('vitest');
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
      await expect(auth.signInWithGitHub()).rejects.toThrow(SERVER_DOWN_MESSAGE);
      vi.unstubAllGlobals();
    });
  });

  describe('autorisation GitHub pour les webhooks', () => {
    const withToken = { ...SESSION, provider_token: 'gho_test' };
    const assign = vi.fn();

    beforeEach(() => {
      assign.mockReset();
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
      vi.stubGlobal('location', { origin: 'http://localhost:4200', assign });
      return () => vi.unstubAllGlobals();
    });

    it('relie GitHub à un compte e-mail en demandant le seul droit sur les webhooks', async () => {
      const auth = await create(true);
      await auth.authorizeGitHubHooks('/app/repositories');
      expect(fake.auth.linkIdentity).toHaveBeenCalledWith({
        provider: 'github',
        options: {
          scopes: 'write:repo_hook',
          redirectTo: 'http://localhost:4200/app/repositories',
          skipBrowserRedirect: true,
        },
      });
      expect(fake.auth.signInWithOAuth).not.toHaveBeenCalled();
      expect(assign).toHaveBeenCalled();
    });

    it('repasse par la connexion GitHub quand le compte est déjà relié', async () => {
      const linked = {
        user: { ...SESSION.user, app_metadata: { providers: ['email', 'github'] } },
      };
      fake.auth.getSession.mockResolvedValue({ data: { session: linked as never }, error: null });
      const auth = await create();
      await auth.authorizeGitHubHooks('/app/repositories');
      expect(fake.auth.signInWithOAuth).toHaveBeenCalled();
      expect(fake.auth.linkIdentity).not.toHaveBeenCalled();
    });

    it('conserve le jeton au retour de GitHub, puis l’oublie à la déconnexion', async () => {
      sessionStorage.setItem('gitwatch.github-hook-request', 'u1');
      fake.auth.getSession.mockResolvedValue({
        data: { session: withToken as never },
        error: null,
      });
      const auth = await create();
      expect(auth.githubHookToken()).toBe('gho_test');
      await auth.logout();
      expect(auth.githubHookToken()).toBeNull();
      expect(sessionStorage.getItem('gitwatch.github-hook-token')).toBeNull();
    });

    it('ignore le jeton d’une simple connexion GitHub ou d’un autre utilisateur', async () => {
      sessionStorage.setItem('gitwatch.github-hook-request', 'quelqu-un-d-autre');
      fake.auth.getSession.mockResolvedValue({
        data: { session: withToken as never },
        error: null,
      });
      const auth = await create();
      expect(auth.githubHookToken()).toBeNull();
    });
  });

  describe('logout', () => {
    it('efface la session locale même si la révocation serveur échoue', async () => {
      const auth = await create(true);
      fake.auth.signOut.mockResolvedValueOnce({ error: { message: 'network' } });
      await auth.logout();
      expect(auth.user()).toBeNull();
      expect(fake.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
    });
  });
});
