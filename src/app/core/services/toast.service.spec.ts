import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let toast: ToastService;

  beforeEach(() => {
    vi.useFakeTimers();
    toast = TestBed.inject(ToastService);
  });
  afterEach(() => vi.useRealTimers());

  it('ajoute puis retire automatiquement un message', () => {
    toast.success('OK');
    expect(toast.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(4_001);
    expect(toast.toasts()).toHaveLength(0);
  });

  it("garde les erreurs plus longtemps que les confirmations", () => {
    toast.error('KO');
    vi.advanceTimersByTime(5_000);
    expect(toast.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(5_001);
    expect(toast.toasts()).toHaveLength(0);
  });

  it('ne duplique pas un message identique déjà affiché', () => {
    toast.error('KO');
    toast.error('KO');
    expect(toast.toasts()).toHaveLength(1);
  });

  it('limite le nombre de messages visibles', () => {
    for (let i = 0; i < 6; i++) toast.info('m' + i);
    expect(toast.toasts().map((t) => t.message)).toEqual(['m2', 'm3', 'm4', 'm5']);
  });

  it('permet de fermer un message', () => {
    toast.error('KO');
    toast.dismiss(toast.toasts()[0].id);
    expect(toast.toasts()).toHaveLength(0);
  });
});
