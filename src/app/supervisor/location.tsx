"use client";

import { useState, useSyncExternalStore } from "react";
import { RadioDot, Sheet, SheetButton } from "@/components/Sheet";
import { usePoll } from "@/hooks/usePoll";
import { pinHeaders, usePin } from "./pin";

/**
 * Which location the supervisor is looking at: "all", or one team (Gajuwaka, Kukatpally…).
 * Chats, jobs, the team space and analytics all follow it. Kept on this device.
 */
const KEY = "fieldnote:location";
const subs = new Set<() => void>();
const read = () => (typeof window === "undefined" ? "all" : (localStorage.getItem(KEY) ?? "all"));

export function useLocation() {
  const raw = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    read,
    () => "all",
  );
  const set = (l: string) => {
    localStorage.setItem(KEY, l);
    subs.forEach((f) => f());
  };
  return [raw, set] as const;
}

export interface Location {
  name: string;
  people: number;
}

/** Locations that exist (from the team), and the chosen one, falling back to "all" if it's gone. */
export function useLocations() {
  const pin = usePin();
  const { data } = usePoll<{ locations: Location[] }>("/api/team", 10_000, { headers: pinHeaders(pin) });
  const [raw, set] = useLocation();
  const locations = data?.locations ?? [];
  const location = raw !== "all" && data && !locations.some((l) => l.name === raw) ? "all" : raw;
  return { location, set, locations, loaded: !!data };
}

export const locationLabel = (l: string) => (l === "all" ? "All locations" : l);
/** "Gajuwaka team", or "Everyone" across locations. */
export const teamLabel = (l: string) => (l === "all" ? "Everyone" : `${l} team`);
/** Is this person in view at the chosen location? */
export const inLocation = (location: string, team?: string) => location === "all" || team === location;

export function LocationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { location, set, locations } = useLocations();
  const total = locations.reduce((s, l) => s + l.people, 0);
  const pick = (l: string) => {
    set(l);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} label="Location" title="Location" subtitle="Chats, jobs, the team space and analytics show this location">
      <SheetButton
        role="radio"
        aria-checked={location === "all"}
        selected={location === "all"}
        title="All locations"
        sub={`${locations.length} location${locations.length === 1 ? "" : "s"} · ${total} people`}
        icon={<span className="text-[15px] font-bold">★</span>}
        iconClass="bg-ink text-white"
        trailing={<RadioDot on={location === "all"} />}
        onClick={() => pick("all")}
      />
      {locations.map((l) => (
        <SheetButton
          key={l.name}
          role="radio"
          aria-checked={location === l.name}
          selected={location === l.name}
          title={l.name}
          sub={`${l.people} ${l.people === 1 ? "person" : "people"}`}
          icon={<span className="text-[15px] font-bold">{l.name.slice(0, 1)}</span>}
          iconClass="bg-pastel text-signal"
          trailing={<RadioDot on={location === l.name} />}
          onClick={() => pick(l.name)}
        />
      ))}
      <p className="px-1 text-[12px] leading-snug text-muted">A new location appears when you add someone there (Team → Add).</p>
    </Sheet>
  );
}

/** "All locations ▾": opens the picker. */
export function LocationButton({ className, children }: { className?: string; children?: (label: string) => React.ReactNode }) {
  const { location } = useLocations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children ? children(locationLabel(location)) : locationLabel(location)}
      </button>
      <LocationSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
