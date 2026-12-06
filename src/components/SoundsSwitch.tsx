"use client";

import { Switch } from "@/components/controls";
import { SheetLabel } from "@/components/Sheet";
import { setNotifications, useNotifyPrefs } from "@/lib/notify";

export function BellSvg({ size = 17 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/** What the switch says under its title: sounds, and whether the phone can notify too. */
function useStatus() {
  const p = useNotifyPrefs();
  const sub = !p.sounds
    ? "Off: no sounds or notifications"
    : p.alerts === "granted"
      ? "Sounds on, and notifications when the app is in the background"
      : p.alerts === "denied"
        ? "Sounds on. Notifications are blocked in the browser's site settings"
        : p.alerts === "unsupported"
          ? "Sounds on. Add FieldNote to the home screen for notifications"
          : "Sounds on. Tap to allow notifications too";
  return { on: p.sounds, sub, ask: p.sounds && p.alerts === "default" };
}

/** A row for a menu sheet (technician Today menu, supervisor phone menu). */
export function SoundsRow() {
  const { on, sub } = useStatus();
  return (
    <SheetLabel
      icon={<BellSvg />}
      iconClass="bg-pastel text-signal"
      title="Sounds & notifications"
      sub={sub}
      trailing={<Switch checked={on} onChange={(v) => void setNotifications(v)} />}
    />
  );
}

/** The supervisor sidebar's version. */
export function SoundsButton() {
  const { on, ask } = useStatus();
  return (
    <button
      type="button"
      onClick={() => void setNotifications(ask ? true : !on)}
      aria-pressed={on}
      className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[14px] font-medium text-muted transition hover:bg-mist hover:text-ink"
    >
      <span className={on ? "text-signal" : undefined}>
        <BellSvg />
      </span>
      <span className="truncate">
        Sounds · <span className="font-semibold text-ink">{on ? (ask ? "On · allow alerts" : "On") : "Off"}</span>
      </span>
    </button>
  );
}
