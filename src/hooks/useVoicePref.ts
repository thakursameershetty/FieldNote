"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_VOICE, voiceById } from "@/lib/voices";

const KEY = "fieldnote:voice";
const listeners = new Set<() => void>();

const read = () => (typeof window === "undefined" ? DEFAULT_VOICE : (localStorage.getItem(KEY) ?? DEFAULT_VOICE));

/** The technician's chosen agent voice, kept on this phone and shared by every screen. */
export function useVoicePref() {
  const id = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT_VOICE,
  );
  const set = useCallback((v: string) => {
    localStorage.setItem(KEY, v);
    listeners.forEach((l) => l());
  }, []);
  return [voiceById(id), set] as const;
}
