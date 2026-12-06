"use client";

import { useSyncExternalStore } from "react";

/**
 * Offline when: navigator.onLine is false, the /api/health ping fails twice in
 * a row (every 10 s, 3 s timeout), the Live socket errors, or Offline mode is on.
 */
type Conn = { online: boolean; offlineMode: boolean; reason: string };

let state: Conn = { online: true, offlineMode: false, reason: "" };
const listeners = new Set<() => void>();
let failures = 0;
let started = false;

function emit(next: Partial<Conn>) {
  const merged = { ...state, ...next };
  if (merged.online === state.online && merged.offlineMode === state.offlineMode && merged.reason === state.reason) return;
  state = merged;
  listeners.forEach((l) => l());
  if (state.online && !state.offlineMode) window.dispatchEvent(new Event("fieldnote:online"));
}

async function ping() {
  if (state.offlineMode) return;
  if (!navigator.onLine) {
    emit({ online: false, reason: "No network" });
    return;
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    const r = await fetch("/api/health", { cache: "no-store", signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(String(r.status));
    failures = 0;
    emit({ online: true, reason: "" });
  } catch {
    failures++;
    if (failures >= 2) emit({ online: false, reason: "Weak signal" });
  }
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const offlineMode = localStorage.getItem("fieldnote:offline-mode") === "1";
  state = { online: navigator.onLine && !offlineMode, offlineMode, reason: offlineMode ? "Offline mode" : navigator.onLine ? "" : "No network" };
  window.addEventListener("online", () => {
    failures = 0;
    void ping();
  });
  window.addEventListener("offline", () => emit({ online: false, reason: "No network" }));
  setInterval(ping, 10_000);
  void ping();
}

export function setOfflineMode(on: boolean) {
  localStorage.setItem("fieldnote:offline-mode", on ? "1" : "0");
  if (on) emit({ offlineMode: true, online: false, reason: "Offline mode" });
  else {
    emit({ offlineMode: false, online: navigator.onLine, reason: navigator.onLine ? "" : "No network" });
    void ping();
  }
}

export function reportLiveFailure() {
  failures = 2;
  void ping();
}

export function isOnline() {
  return state.online && !state.offlineMode;
}

const subscribe = (fn: () => void) => {
  start();
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const server: Conn = { online: true, offlineMode: false, reason: "" };

export function useConnectivity() {
  return useSyncExternalStore(subscribe, () => state, () => server);
}
