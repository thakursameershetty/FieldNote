"use client";

import { useSyncExternalStore } from "react";
import { Switch } from "@/components/controls";
import { SheetLabel } from "@/components/Sheet";
import { pinHeaders, usePin } from "./pin";

/**
 * Demo auto-approve: with no supervisor at hand (a judge trying the technician's phone),
 * every request approves itself after a few seconds. One copy for the dashboard, loaded once.
 */
type Rules = { timeoutSec: number; demoAutoApproveSec: number };
let current: Rules = { timeoutSec: 300, demoAutoApproveSec: 5 };
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function load() {
  void fetch("/api/settings", { cache: "no-store" })
    .then((r) => r.json())
    .then((j: { approvals?: Rules }) => {
      if (j.approvals) {
        current = j.approvals;
        emit();
      }
    })
    .catch(() => undefined);
}

function subscribe(f: () => void) {
  subs.add(f);
  if (!loaded) {
    loaded = true;
    load();
  }
  return () => subs.delete(f);
}

export function useApprovalRules() {
  const pin = usePin();
  const rules = useSyncExternalStore(subscribe, () => current, () => current);
  const setDemo = (on: boolean) => {
    current = { ...current, demoAutoApproveSec: on ? 5 : 0 };
    emit();
    void fetch("/api/settings", { method: "POST", headers: pinHeaders(pin), body: JSON.stringify({ demoAutoApprove: on }) })
      .then(load)
      .catch(() => undefined);
  };
  return [rules, setDemo] as const;
}

function CheckSvg() {
  return (
    <svg aria-hidden width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </svg>
  );
}

function sub(r: Rules) {
  const min = Math.round(r.timeoutSec / 60);
  return r.demoAutoApproveSec > 0
    ? `On: requests approve themselves after ${r.demoAutoApproveSec}s, for demos`
    : `Off: with no answer in ${min} min, discounts and warranty fall back to the normal price; other requests wait`;
}

/** A row for the supervisor's phone menu. */
export function AutoApproveRow() {
  const [rules, setDemo] = useApprovalRules();
  return (
    <SheetLabel
      icon={<CheckSvg />}
      iconClass="bg-pastel text-signal"
      title="Demo auto-approve"
      sub={sub(rules)}
      trailing={<Switch checked={rules.demoAutoApproveSec > 0} onChange={setDemo} />}
    />
  );
}

/** The supervisor sidebar's version. */
export function AutoApproveButton() {
  const [rules, setDemo] = useApprovalRules();
  const on = rules.demoAutoApproveSec > 0;
  return (
    <button
      type="button"
      onClick={() => setDemo(!on)}
      aria-pressed={on}
      title={sub(rules)}
      className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[14px] font-medium text-muted transition hover:bg-mist hover:text-ink"
    >
      <span className={on ? "text-signal" : undefined}>
        <CheckSvg />
      </span>
      <span className="truncate">
        Demo auto-approve · <span className="font-semibold text-ink">{on ? `On · ${rules.demoAutoApproveSec}s` : "Off"}</span>
      </span>
    </button>
  );
}
