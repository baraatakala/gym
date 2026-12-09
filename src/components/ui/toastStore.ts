import { useSyncExternalStore } from 'react';

export interface ToastItem {
  id: number;
  kind: 'error' | 'success';
  message: string;
}

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(kind: ToastItem['kind'], message: string) {
  // The same message twice in a row (e.g. a double tap) shows once.
  if (items.at(-1)?.message === message) return;
  const id = nextId++;
  items = [...items, { id, kind, message }].slice(-3);
  emit();
  setTimeout(() => dismissToast(id), kind === 'error' ? 7000 : 3500);
}

export const toast = {
  error: (message: string) => push('error', message),
  success: (message: string) => push('success', message),
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => items;

export const useToasts = () => useSyncExternalStore(subscribe, snapshot, snapshot);
