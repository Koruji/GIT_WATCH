import { Provider } from '@angular/core';
import { vi } from 'vitest';
import { SupabaseService } from '../app/core/services/supabase.service';

/** Résultat d'une requête PostgREST simulée. */
export interface FakeResult {
  data: unknown;
  error: unknown;
}

export interface RecordedCall {
  readonly table: string;
  readonly op: string;
  readonly filters: readonly [string, unknown][];
  readonly payload: unknown;
}

const OPS = ['select', 'insert', 'update', 'delete', 'upsert'] as const;

/** Requête chaînable et « awaitable », comme celles de supabase-js. */
class FakeQuery implements PromiseLike<FakeResult> {
  private op = '';
  private payload: unknown;
  private readonly filters: [string, unknown][] = [];

  constructor(
    private readonly table: string,
    private readonly owner: FakeSupabase,
  ) {
    for (const name of OPS) {
      (this as Record<string, unknown>)[name] = (arg?: unknown) => {
        if (!this.op) {
          this.op = name;
          this.payload = arg;
        }
        return this;
      };
    }
  }

  eq(column: string, value: unknown): this {
    this.filters.push([column, value]);
    return this;
  }
  order(): this {
    return this;
  }
  limit(): this {
    return this;
  }
  returns(): this {
    return this;
  }
  maybeSingle(): this {
    return this;
  }

  then<R1 = FakeResult, R2 = never>(
    onFulfilled?: ((value: FakeResult) => R1 | PromiseLike<R1>) | null,
    onRejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    const call: RecordedCall = {
      table: this.table,
      op: this.op || 'select',
      filters: this.filters,
      payload: this.payload,
    };
    this.owner.calls.push(call);
    return Promise.resolve(this.owner.resolve(call)).then(onFulfilled, onRejected);
  }
}

/** Faux canal Realtime : permet de simuler les changements de statut. */
export class FakeChannel {
  statusCallback: ((status: string) => void) | null = null;
  readonly handlers: {
    filter: { table: string; event: string };
    cb: (payload: unknown) => void;
  }[] = [];

  on(
    _type: string,
    filter: { table: string; event: string },
    cb: (payload: unknown) => void,
  ): this {
    this.handlers.push({ filter, cb });
    return this;
  }
  subscribe(cb?: (status: string) => void): this {
    this.statusCallback = cb ?? null;
    return this;
  }
  emitStatus(status: string): void {
    this.statusCallback?.(status);
  }
  emit(table: string, payload: unknown): void {
    this.handlers.filter((h) => h.filter.table === table).forEach((h) => h.cb(payload));
  }
}

/**
 * Faux client supabase-js pour les tests : aucune requête réseau.
 * `respond('events', {...})` ou `respond('event_reads.insert', {...})` configure les réponses.
 */
export class FakeSupabase {
  readonly calls: RecordedCall[] = [];
  readonly channelInstance = new FakeChannel();
  private readonly responses = new Map<string, FakeResult | ((call: RecordedCall) => FakeResult)>();

  readonly auth = {
    getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signInWithPassword: vi.fn(async (_c: unknown): Promise<{ data: unknown; error: unknown }> => ({
      data: {},
      error: null,
    })),
    signUp: vi.fn(async (_c: unknown): Promise<{ data: unknown; error: unknown }> => ({
      data: { session: null },
      error: null,
    })),
    signOut: vi.fn(async (_o?: unknown): Promise<{ error: unknown }> => ({ error: null })),
    updateUser: vi.fn(async (_a: unknown): Promise<{ error: unknown }> => ({ error: null })),
    linkIdentity: vi.fn(
      async (_o: unknown): Promise<{ data: { url: string | null }; error: unknown }> => ({
        data: { url: 'https://github.com/login/oauth/link' },
        error: null,
      }),
    ),
    signInWithOAuth: vi.fn(
      async (_o: unknown): Promise<{ data: { url: string | null }; error: unknown }> => ({
        data: { url: 'https://github.com/login/oauth' },
        error: null,
      }),
    ),
  };

  readonly removeChannel = vi.fn(async () => 'ok');

  /** Les fonctions SQL se configurent comme une table : `respond('rpc.my_invitations', …)`. */
  rpc(name: string, args?: unknown): Promise<FakeResult> {
    const call: RecordedCall = { table: `rpc.${name}`, op: 'rpc', filters: [], payload: args };
    this.calls.push(call);
    return Promise.resolve(this.resolve(call));
  }

  from(table: string): FakeQuery {
    return new FakeQuery(table, this);
  }

  channel(): FakeChannel {
    return this.channelInstance;
  }

  respond(key: string, result: Partial<FakeResult> | ((call: RecordedCall) => FakeResult)): void {
    this.responses.set(
      key,
      typeof result === 'function' ? result : { data: null, error: null, ...result },
    );
  }

  resolve(call: RecordedCall): FakeResult {
    const r = this.responses.get(`${call.table}.${call.op}`) ?? this.responses.get(call.table);
    if (!r) return { data: [], error: null };
    return typeof r === 'function' ? r(call) : r;
  }

  callsTo(table: string, op?: string): RecordedCall[] {
    return this.calls.filter((c) => c.table === table && (!op || c.op === op));
  }
}

/** Fournit un faux SupabaseService (à utiliser dans `TestBed.configureTestingModule({ providers })`). */
export function provideFakeSupabase(fake: FakeSupabase): Provider {
  return { provide: SupabaseService, useValue: { client: fake } };
}
