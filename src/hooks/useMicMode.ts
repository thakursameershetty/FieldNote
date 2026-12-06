"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { MicMode } from "@/lib/live/gate";

const KEY = "fieldnote:micmode";
const MODES: MicMode[] = ["auto", "normal", "noisy", "hold"];
const listeners = new Set<() => void>();

const read = (): MicMode => {
  if (typeof window === "undefined") return "auto";
  const v = localStorage.getItem(KEY) as MicMode | null;
  return v && MODES.includes(v) ? v : "auto";
};

/** How the mic picks up speech (auto / normal / noisy place / hold to talk), kept on this phone. */
export function useMicMode() {
  const mode = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => "auto" as MicMode,
  );
  const set = useCallback((m: MicMode) => {
    localStorage.setItem(KEY, m);
    listeners.forEach((l) => l());
  }, []);
  return [mode, set] as const;
}
