import { useCallback, useSyncExternalStore } from 'react';

/** Device-local preferences (not stored in the database). */
const listeners = new Set<() => void>();
// Used when localStorage is unavailable (e.g. some private modes): the value then lasts until reload.
const memory = new Map<string, string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === localStorage) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept in memory only.
  }
}

export function useLocalFlag(key: string, fallback = false): [boolean, (value: boolean) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const value = raw === null ? fallback : raw === '1';
  const set = useCallback(
    (next: boolean) => {
      write(key, next ? '1' : '0');
      for (const l of listeners) l();
    },
    [key],
  );
  return [value, set];
}

export const DEMO_FLAG_KEY = 'gym-tracker:show-demo';
