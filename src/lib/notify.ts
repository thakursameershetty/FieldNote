"use client";

import { useSyncExternalStore } from "react";
import { haptic, type Haptic } from "@/lib/haptics";

/**
 * Sounds and notifications. The sounds are synthesised with Web Audio (no files to load
 * or cache): a bright rising chime for an approval, a soft falling pair for a rejection,
 * and a light blip for a new message or request.
 *
 * Phones only allow audio after a tap, so the first tap anywhere unlocks it
 * (`installSounds`). System notifications appear only while the app is out of view: on
 * screen, the sound and the in-app banner are enough.
 */
export type Sound = "approve" | "reject" | "message" | "request";

const SOUND_KEY = "fieldnote:sounds";
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Unlock audio on the first tap (phones block it until then). Returns a cleanup. */
export function installSounds() {
  const unlock = () => {
    const c = audio();
    if (!c) return;
    // A silent blip inside the gesture is what iOS needs to let later sounds play.
    const o = c.createOscillator();
    const g = c.createGain();
    g.gain.value = 0;
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.01);
    if (c.state === "running") off();
  };
  const off = () => {
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
  return off;
}

/** One soft bell note: a sine with a faint octave shimmer and a gentle tail. */
function note(c: AudioContext, out: AudioNode, freq: number, at: number, len: number, peak: number, type: OscillatorType = "sine") {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  g.connect(out);
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  o.connect(g);
  o.start(at);
  o.stop(at + len + 0.05);
  // Shimmer: the octave above, quieter and shorter, so it rings like a bell rather than beeps.
  const g2 = c.createGain();
  g2.gain.setValueAtTime(0.0001, at);
  g2.gain.exponentialRampToValueAtTime(peak * 0.22, at + 0.01);
  g2.gain.exponentialRampToValueAtTime(0.0001, at + len * 0.55);
  g2.connect(out);
  const o2 = c.createOscillator();
  o2.frequency.setValueAtTime(freq * 2, at);
  o2.connect(g2);
  o2.start(at);
  o2.stop(at + len);
}

/** Play one of the app's sounds now (does nothing when sounds are off or audio is locked). */
export function playSound(kind: Sound) {
  if (!soundsOn()) return;
  const c = audio();
  if (!c || c.state !== "running") return;
  const t = c.currentTime + 0.02;
  // A low-pass keeps everything warm on phone speakers; one master level for all sounds.
  const out = c.createBiquadFilter();
  out.type = "lowpass";
  out.frequency.value = kind === "reject" ? 1800 : 5200;
  const master = c.createGain();
  master.gain.value = 0.9;
  out.connect(master).connect(c.destination);
  switch (kind) {
    case "approve":
      // C major arpeggio up to the octave: the "done, all good" chime.
      note(c, out, 523.25, t, 0.5, 0.22); // C5
      note(c, out, 659.25, t + 0.085, 0.5, 0.22); // E5
      note(c, out, 783.99, t + 0.17, 0.55, 0.22); // G5
      note(c, out, 1046.5, t + 0.26, 0.9, 0.26); // C6
      break;
    case "reject":
      // Two soft, falling notes: clear, but not an alarm.
      note(c, out, 493.88, t, 0.32, 0.24, "triangle"); // B4
      note(c, out, 369.99, t + 0.16, 0.6, 0.26, "triangle"); // F#4
      break;
    case "request":
      // Two quick rising notes: someone needs you.
      note(c, out, 880, t, 0.28, 0.2); // A5
      note(c, out, 1318.5, t + 0.11, 0.5, 0.2); // E6
      break;
    case "message":
      note(c, out, 1174.7, t, 0.35, 0.16); // D6, one light drop
      break;
  }
}

// ── Preference ────────────────────────────────────────────────────────────────

function soundsOn() {
  if (typeof localStorage === "undefined") return true;
  return localStorage.getItem(SOUND_KEY) !== "off";
}

type Prefs = { sounds: boolean; alerts: NotificationPermission | "unsupported" };
let cached: Prefs | null = null;
const SERVER: Prefs = { sounds: true, alerts: "default" };

function readPrefs(): Prefs {
  const next: Prefs = {
    sounds: soundsOn(),
    alerts: typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  };
  if (!cached || cached.sounds !== next.sounds || cached.alerts !== next.alerts) cached = next;
  return cached;
}

/** Whether sounds are on and whether the phone may show notifications. */
export function useNotifyPrefs() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      window.addEventListener("focus", l);
      return () => {
        listeners.delete(l);
        window.removeEventListener("focus", l);
      };
    },
    readPrefs,
    () => SERVER,
  );
}

/**
 * Turn sounds and notifications on or off. Turning on asks for permission to notify
 * (it must run inside the tap) and plays the approval chime so you know what to listen for.
 */
export async function setNotifications(on: boolean) {
  localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  listeners.forEach((l) => l());
  if (!on) return;
  audio();
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    await Notification.requestPermission().catch(() => undefined);
  }
  listeners.forEach((l) => l());
  setTimeout(() => playSound("approve"), 60);
}

// ── Notify ────────────────────────────────────────────────────────────────────

export interface Notice {
  title: string;
  body?: string;
  /** Same tag replaces the earlier notification instead of stacking. */
  tag: string;
  /** Where a tap on the notification or banner goes. */
  url?: string;
  sound: Sound;
  tone?: "done" | "danger" | "signal" | "ink";
}

type Shown = Notice & { id: number };
const bannerListeners = new Set<(n: Shown) => void>();
let seq = 0;

/** The in-app banner listens here. */
export function onNotice(fn: (n: Shown) => void) {
  bannerListeners.add(fn);
  return () => void bannerListeners.delete(fn);
}

const HAPTIC: Record<Sound, Haptic> = { approve: "success", reject: "warning", request: "press", message: "tap" };

/** Sound, haptic, banner, and a system notification when the app is out of view. */
export function notify(n: Notice, opts: { haptic?: boolean } = {}) {
  playSound(n.sound);
  if (opts.haptic !== false) haptic(HAPTIC[n.sound]);
  const shown = { ...n, id: ++seq };
  bannerListeners.forEach((l) => l(shown));
  if (document.visibilityState === "visible" || !soundsOn()) return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: n.body,
    tag: n.tag,
    renotify: true,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: n.url ?? location.pathname },
    vibrate: n.sound === "reject" ? [16, 80, 16] : [8, 60, 16],
  };
  // Android Chrome only shows notifications through the service worker.
  if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
    void navigator.serviceWorker.ready.then((r) => r.showNotification(n.title, options)).catch(() => undefined);
  } else {
    try {
      const sys = new Notification(n.title, options);
      sys.onclick = () => {
        window.focus();
        if (n.url) location.assign(n.url);
        sys.close();
      };
    } catch {
      /* not allowed outside a service worker here */
    }
  }
}
