"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "fieldnote:tech";
const DEFAULT = "ravi";
const listeners = new Set<() => void>();

const read = () => {
  if (typeof window === "undefined") return DEFAULT;
  // A sign-in link from the supervisor (/?tech=sunil) sets who uses this phone.
  const fromLink = new URLSearchParams(location.search).get("tech");
  if (fromLink && /^[a-z0-9-]{1,40}$/.test(fromLink) && localStorage.getItem(KEY) !== fromLink) localStorage.setItem(KEY, fromLink);
  return localStorage.getItem(KEY) ?? DEFAULT;
};

/** Which technician is using this phone. Kept on the phone; switchable from the Today menu. */
export function useTechId() {
  const id = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT,
  );
  const set = useCallback((next: string) => {
    localStorage.setItem(KEY, next);
    // Drop the sign-in link from the address bar so it doesn't switch back on reload.
    if (location.search.includes("tech=")) history.replaceState(null, "", location.pathname);
    listeners.forEach((l) => l());
  }, []);
  return [id, set] as const;
}

const chosen = () => {
  read(); // a sign-in link counts as a choice
  return localStorage.getItem(KEY) !== null;
};

/** Whether someone has said who uses this phone. null until the browser has checked. */
export function useTechChosen() {
  return useSyncExternalStore<boolean | null>(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    chosen,
    () => null,
  );
}
