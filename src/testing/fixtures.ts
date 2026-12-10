import { GitEvent } from '../app/core/models/git-event.model';
import { User } from '../app/core/models/user.model';

export const TEST_USER: User = {
  id: 'u1',
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  role: 'owner',
  tenantId: 't1',
  tenantName: 'Espace de test',
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00Z',
};

/** Événement prêt à l'emploi ; `overrides` permet d'adapter chaque cas de test. */
export function makeEvent(overrides: Partial<GitEvent> = {}): GitEvent {
  return {
    id: 'e1',
    repoId: 'r1',
    repoFullName: 'acme/api',
    eventType: 'push',
    ref: 'main',
    author: { login: 'ada' },
    title: 'fix: corrige le bug de login',
    url: 'https://github.com/acme/api/commit/1',
    receivedAt: '2026-12-08T10:00:00Z',
    status: 'done',
    read: false,
    analysis: {
      category: 'bug',
      urgency: 'high',
      labels: ['auth'],
      summary: 'Corrige une boucle de redirection.',
      model: 'test-model',
      createdAt: '2026-12-08T10:01:00Z',
    },
    ...overrides,
  };
}

/** Ligne SQL `events` (avec jointures) telle que renvoyée par Supabase. */
export function makeEventRow(
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    repository_id: 'r1',
    event_type: 'push',
    ref: 'main',
    author_login: 'ada',
    title: `commit ${id}`,
    url: `https://github.com/acme/api/commit/${id}`,
    commits_count: 2,
    files_changed: 3,
    additions: 10,
    deletions: 4,
    pr_number: null,
    status: 'done',
    received_at: '2026-12-08T10:00:00Z',
    analyses: {
      category: 'feature',
      urgency: 'medium',
      labels: ['api'],
      summary: 'Ajoute une route.',
      model: 'test-model',
      created_at: '2026-12-08T10:01:00Z',
    },
    repositories: { full_name: 'acme/api' },
    ...overrides,
  };
}

export const REPO_ROWS = [
  { id: 'r1', full_name: 'acme/api', default_branch: 'main', active: true, webhook_status: 'ok' },
  {
    id: 'r2',
    full_name: 'acme/web',
    default_branch: 'main',
    active: false,
    webhook_status: 'pending',
  },
];

/** jsdom n'implémente pas `matchMedia` : on le simule (utilisé par SettingsService et le dashboard). */
export function stubMatchMedia(matches = false): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList =>
      ({
        matches,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
        onchange: null,
      }) as MediaQueryList,
  });
}

/** Laisse les promesses et les microtâches en attente se résoudre. */
export const flushAsync = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));
