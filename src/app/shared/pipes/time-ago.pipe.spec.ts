import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimeAgoPipe } from './time-ago.pipe';

describe('TimeAgoPipe', () => {
  const pipe = new TimeAgoPipe();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('renvoie un tiret pour une valeur absente', () => {
    expect(pipe.transform(null)).toBe('—');
    expect(pipe.transform(undefined)).toBe('—');
    expect(pipe.transform('')).toBe('—');
  });

  it('affiche les secondes, minutes, heures et jours', () => {
    expect(pipe.transform('2026-12-08T11:59:30Z')).toBe('il y a 30 secondes');
    expect(pipe.transform('2026-12-08T11:55:00Z')).toBe('il y a 5 minutes');
    expect(pipe.transform('2026-12-08T09:00:00Z')).toBe('il y a 3 heures');
    expect(pipe.transform('2026-12-07T12:00:00Z')).toBe('hier');
    expect(pipe.transform('2026-12-05T12:00:00Z')).toBe('il y a 3 jours');
  });

  it('gère une date future', () => {
    expect(pipe.transform('2026-12-08T12:10:00Z')).toBe('dans 10 minutes');
  });
});
