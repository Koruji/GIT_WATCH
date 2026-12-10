import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSupabase, provideFakeSupabase } from '../../../testing/fake-supabase';
import { SERVER_DOWN_MESSAGE } from '../errors/error-message';
import { GatewayService } from './gateway.service';

const jsonResponse = (status: number, body: unknown): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe('GatewayService', () => {
  let fake: FakeSupabase;
  let gateway: GatewayService;
  const fetchMock = vi.fn();

  beforeEach(() => {
    fake = new FakeSupabase();
    fake.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'jwt-123' } as never },
      error: null,
    });
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({ providers: [provideFakeSupabase(fake)] });
    gateway = TestBed.inject(GatewayService);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("envoie le JWT et le corps nettoyé lors de l'ajout d'un dépôt", async () => {
    const created = { repository: { id: 'r1' }, webhook: { url: 'u', secret: 's' } };
    fetchMock.mockResolvedValue(jsonResponse(201, created));

    const result = await gateway.addRepository('  acme/api ', ' develop ');

    expect(result).toEqual(created);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/repositories$/);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer jwt-123');
    expect(JSON.parse(init.body as string)).toEqual({
      fullName: 'acme/api',
      defaultBranch: 'develop',
    });
  });

  it('omet la branche par défaut quand elle est vide', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, {}));
    await gateway.addRepository('acme/api', '   ');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ fullName: 'acme/api' });
  });

  it("refuse d'appeler la Gateway sans session", async () => {
    fake.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(gateway.addRepository('acme/api')).rejects.toThrow('Session expirée');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('restitue le message français renvoyé par la Gateway pour une erreur 4xx', async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { message: 'Ce dépôt est déjà surveillé.' }));
    await expect(gateway.addRepository('acme/api')).rejects.toThrow('Ce dépôt est déjà surveillé.');
  });

  it("masque le détail technique d'une erreur 5xx", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { message: 'ECONNREFUSED 10.0.0.3:5432' }));
    await expect(gateway.addRepository('acme/api')).rejects.toThrow(SERVER_DOWN_MESSAGE);
  });

  it("n'envoie le jeton GitHub que s'il est fourni", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(201, {}));
    await gateway.addRepository('acme/api', undefined, undefined, 'gho_test');
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string)).toEqual({
      fullName: 'acme/api',
      githubToken: 'gho_test',
    });
  });

  it('affiche le message de la Gateway pour une limite de relances (429)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(429, { code: 'RETRY_LIMIT', message: 'Limite de relances atteinte.' }),
    );
    await expect(gateway.retryEvent('e1')).rejects.toThrow('Limite de relances atteinte.');
  });

  it('signale une session expirée (401) et une limite de débit (429)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: 'jwt malformed' }));
    await expect(gateway.addRepository('acme/api')).rejects.toThrow(/session a expiré/);
    fetchMock.mockResolvedValueOnce(jsonResponse(429, {}));
    await expect(gateway.addRepository('acme/api')).rejects.toThrow(/Trop de tentatives/);
  });

  it('traite une réponse non JSON comme une panne', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => Promise.reject(new Error('html')),
    });
    await expect(gateway.addRepository('acme/api')).rejects.toThrow(SERVER_DOWN_MESSAGE);
  });

  it('traite une erreur réseau comme une panne', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(gateway.addRepository('acme/api')).rejects.toThrow(SERVER_DOWN_MESSAGE);
  });

  it("relance l'analyse sans corps, avec l'identifiant encodé", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, {}));
    await gateway.retryEvent('a/b');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/events\/a%2Fb\/retry$/);
    expect(init.body).toBeUndefined();
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });
});
