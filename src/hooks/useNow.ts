import { useSyncExternalStore } from 'react';

/**
 * Shared clocks for live timers. Each runs only while something is subscribed,
 * and renders stay pure (no Date.now() during render).
 */
function createClock(intervalMs: number) {
  let now = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (timer === undefined) {
      now = Date.now();
      timer = setInterval(() => {
        now = Date.now();
        for (const l of listeners) l();
      }, intervalMs);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    };
  };
  const getSnapshot = () => now;
  return () => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Current time in ms, updated every second (live workout timers). */
export const useNow = createClock(1000);

/** Current time in ms, updated every minute (dates such as "today"). */
export const useMinuteNow = createClock(60_000);
