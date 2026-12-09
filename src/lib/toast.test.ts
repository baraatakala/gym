import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentToasts, dismissToast, subscribeToToasts, toast, TOAST_MS } from './toast';

describe('toast messages', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    currentToasts().forEach((t) => dismissToast(t.id));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the same message once when it is repeated', () => {
    toast.success('Workout saved.');
    toast.success('Workout saved.');
    expect(currentToasts().map((t) => t.message)).toEqual(['Workout saved.']);
  });

  it('keeps the three latest and tells subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToToasts(listener);
    ['one', 'two', 'three', 'four'].forEach((m) => toast.error(m));
    expect(currentToasts().map((t) => t.message)).toEqual(['two', 'three', 'four']);
    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
  });

  it('removes a message after its time, errors later than successes', () => {
    toast.success('Saved.');
    toast.error('Could not save.');
    vi.advanceTimersByTime(TOAST_MS.success);
    expect(currentToasts().map((t) => t.message)).toEqual(['Could not save.']);
    vi.advanceTimersByTime(TOAST_MS.error - TOAST_MS.success);
    expect(currentToasts()).toEqual([]);
  });
});
