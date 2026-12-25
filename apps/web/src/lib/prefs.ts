import { useSyncExternalStore } from 'react';

/**
 * Tiny persisted-preference store (localStorage + in-memory subscribers), shared by the
 * theme, language and sidebar state. Safe in tests and private mode (falls back silently).
 */
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function setPref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: keep the in-memory change only */
  }
  memory.set(key, value);
  listeners.get(key)?.forEach((listener) => listener());
}

const memory = new Map<string, string>();

export function getPref(key: string): string | null {
  return memory.get(key) ?? read(key);
}

export function usePref<T extends string>(key: string, fallback: T): T {
  return useSyncExternalStore(
    (listener) => {
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => set.delete(listener);
    },
    () => (getPref(key) as T | null) ?? fallback,
    () => fallback,
  );
}
