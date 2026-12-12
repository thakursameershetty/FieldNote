"use client";

import { useState } from "react";
import { GaugeIcon } from "@/components/icons/gauge";
import { Icon } from "@/components/Icon";
import { SheetButton } from "@/components/Sheet";
import { usePoll } from "@/hooks/usePoll";
import { cn } from "@/lib/utils";

type Row = { role: string; today: number; dayLimit?: number; left?: number; level: "ok" | "high" | "blocked"; retryAfterMs?: number };
type Left = { resetsAt?: string; level: Row["level"]; rows: Row[] };

const TILE = { ok: "bg-pastel text-signal", high: "bg-offline-bg text-offline", blocked: "bg-danger-bg text-danger" } as const;
const TEXT = { ok: "text-ink", high: "text-offline", blocked: "text-danger" } as const;
const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

/** Technician menu row: Gemini requests left today and when the daily quota resets. Tap for each feature. */
export function UsageLeftRow() {
  const data = usePoll<Left>("/api/usage/left", 30_000).data;
  const [open, setOpen] = useState(false);
  const limited = data?.rows.filter((r) => r.left !== undefined) ?? [];
  const tight = [...limited].sort((a, b) => a.left! / a.dayLimit! - b.left! / b.dayLimit!)[0];
  const at = clock(data?.resetsAt);
  const level = data?.level ?? "ok";
  return (
    <>
      <SheetButton
        icon={<Icon icon={GaugeIcon} size={17} />}
        iconClass={TILE[level]}
        title={level === "blocked" ? "Gemini: at today's limit" : "Gemini today"}
        sub={
          !data
            ? "Checking…"
            : tight
              ? `${tight.role}: ${tight.left} of ${tight.dayLimit} left · resets ${at}`
              : `No limits set · resets ${at}`
        }
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      />
      {open && data && (
        <div className="mx-1 mb-1 rounded-2xl bg-mist px-4 py-3">
          {data.rows.map((r) => (
            <div key={r.role} className="flex items-baseline justify-between gap-3 py-1 text-[14px]">
              <span className="text-ink">{r.role}</span>
              <span className={cn("shrink-0 font-semibold tabular-nums", TEXT[r.level])}>
                {r.left !== undefined ? (
                  <>
                    {r.left} left<span className="font-medium text-muted"> of {r.dayLimit}</span>
                  </>
                ) : (
                  <>
                    {r.today}
                    <span className="font-medium text-muted"> used</span>
                  </>
                )}
              </span>
            </div>
          ))}
          <p className="mt-1.5 text-[12.5px] text-muted">Resets at {at} each day. At a limit, voice notes still save and sync later.</p>
        </div>
      )}
    </>
  );
}
