/**
 * Short messages after an action ("Workout saved.", or what went wrong). A tiny store with no React in it, so the
 * data layer and the pages can both report; `components/ui/Toaster.tsx` renders the messages.
 */
export interface ToastItem {
  id: number;
  kind: 'error' | 'success';
  message: string;
}

/** How long a message stays: errors longer, so there is time to read how to fix the problem. */
export const TOAST_MS = { error: 7000, success: 3500 } as const;
const MAX_VISIBLE = 3;

let items: readonly ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(kind: ToastItem['kind'], message: string) {
  // The same message twice in a row (e.g. a double tap) shows once.
  if (items.at(-1)?.message === message) return;
  const id = nextId++;
  items = [...items, { id, kind, message }].slice(-MAX_VISIBLE);
  emit();
  setTimeout(() => dismissToast(id), TOAST_MS[kind]);
}

export const toast = {
  error: (message: string) => push('error', message),
  success: (message: string) => push('success', message),
};

/** For useSyncExternalStore in the Toaster. */
export function subscribeToToasts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const currentToasts = () => items;
