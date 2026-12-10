import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFLINE_MESSAGE, SERVER_DOWN_MESSAGE, toErrorMessage } from './error-message';

describe('toErrorMessage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renvoie le message de repli pour une erreur inconnue', () => {
    expect(toErrorMessage(new Error('boom SQL interne'), 'Échec.')).toBe('Échec.');
    expect(toErrorMessage(null, 'Échec.')).toBe('Échec.');
  });

  it('ne laisse jamais fuiter un message technique', () => {
    const msg = toErrorMessage(
      { message: 'duplicate key value violates unique constraint "x"' },
      'Échec.',
    );
    expect(msg).toBe('Échec.');
  });

  it('détecte une session expirée', () => {
    expect(toErrorMessage({ code: 'PGRST301', message: 'JWT expired' }, 'Échec.')).toMatch(
      /session a expiré/,
    );
    expect(toErrorMessage({ status: 401, message: '' }, 'Échec.')).toMatch(/session a expiré/);
  });

  it('détecte un refus de droits (RLS)', () => {
    expect(toErrorMessage({ code: '42501', message: 'permission denied' }, 'Échec.')).toMatch(
      /droits/,
    );
    expect(
      toErrorMessage({ message: 'new row violates row-level security policy' }, 'Échec.'),
    ).toMatch(/droits/);
  });

  it('détecte une limitation de débit', () => {
    expect(toErrorMessage({ status: 429, message: '' }, 'Échec.')).toMatch(/Trop de tentatives/);
  });

  it('détecte une panne réseau ou serveur', () => {
    expect(toErrorMessage({ status: 503, message: '' }, 'Échec.')).toBe(SERVER_DOWN_MESSAGE);
    expect(toErrorMessage(new TypeError('Failed to fetch'), 'Échec.')).toBe(SERVER_DOWN_MESSAGE);
  });

  it('signale le mode hors ligne en priorité', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(toErrorMessage({ status: 503 }, 'Échec.')).toBe(OFFLINE_MESSAGE);
  });
});
