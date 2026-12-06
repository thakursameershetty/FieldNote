"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { DEFAULT_LANGS, LANGUAGES } from "@/lib/languages";

const KEY = "fieldnote:langs";
const DEFAULT = DEFAULT_LANGS.join(",");
const listeners = new Set<() => void>();

const read = () => (typeof window === "undefined" ? DEFAULT : (localStorage.getItem(KEY) ?? DEFAULT));

/** The languages this technician works in, kept on this phone and shared by every screen. */
export function useLangPref() {
  const raw = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT,
  );
  const codes = useMemo(() => {
    const picked = raw.split(",").filter((c) => LANGUAGES.some((l) => l.code === c));
    return picked.length ? picked : DEFAULT_LANGS;
  }, [raw]);
  const set = useCallback((next: string[]) => {
    if (!next.length) return;
    localStorage.setItem(KEY, LANGUAGES.filter((l) => next.includes(l.code)).map((l) => l.code).join(","));
    listeners.forEach((l) => l());
  }, []);
  return [codes, set] as const;
}
