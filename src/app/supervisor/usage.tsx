"use client";

import { useState } from "react";
import { GaugeIcon } from "@/components/icons/gauge";
import { Icon } from "@/components/Icon";
import { Sheet, SheetButton } from "@/components/Sheet";
import { usePoll } from "@/hooks/usePoll";
import { cn } from "@/lib/utils";
import { pinHeaders, usePin } from "./pin";

type Row = {
  model: string;
  role: string;
  today: number;
  dayLimit?: number;
  lastMinute: number;
  minLimit?: number;
  level: "ok" | "high" | "blocked";
  reason?: "day" | "minute" | "quota" | "slow";
  retryAfterMs?: number;
  resetsInMs: number;
  resetsAt: string;
  left?: number;
};
type Usage = { level: Row["level"]; rows: Row[] };

const LEVEL = {
  ok: { word: "OK", tile: "bg-pastel text-signal", bar: "bg-signal", text: "text-ink" },
  high: { word: "High", tile: "bg-offline-bg text-offline", bar: "bg-[#e09a1a]", text: "text-offline" },
  blocked: { word: "At limit", tile: "bg-danger-bg text-danger", bar: "bg-danger", text: "text-danger" },
} as const;

const wait = (ms = 0) => {
  const m = Math.ceil(ms / 60_000);
  return m < 2 ? "a minute" : m < 90 ? `${m} min` : `${Math.round(m / 60)} h`;
};

/** "1:30 PM" in the viewer's own time zone. */
export const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

function useUsage() {
  const pin = usePin();
  return usePoll<Usage>("/api/usage", 15_000, { headers: pinHeaders(pin) }).data;
}

function status(r: Row) {
  if (r.level === "blocked") {
    const why = r.reason === "day" ? "Daily limit reached" : r.reason === "minute" ? "Too many this minute" : r.reason === "slow" ? "Not answering" : "Gemini says out of quota";
    return `${why} · back in ${wait(r.retryAfterMs)}`;
  }
  if (r.level === "high") return "Close to the limit";
  return r.dayLimit === undefined && r.minLimit === undefined ? "Counted, no limit set" : "Room left";
}

/** Gemini usage per model, against the server's limits. */
function UsageSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: Usage | null }) {
  const resets = data?.rows[0]?.resetsInMs;
  const at = clock(data?.rows[0]?.resetsAt);
  return (
    <Sheet open={open} onClose={onClose} title="Gemini usage" subtitle="Requests today on this server, per model" label="Gemini usage">
      <div className="flex flex-col gap-2.5 px-1 pb-2">
        {at && (
          <div className="flex items-center justify-between rounded-2xl bg-pastel px-4 py-2.5 text-[13.5px]">
            <span className="font-medium text-ink">Daily quota resets at {at}</span>
            <span className="tabular-nums text-muted">in {wait(resets)}</span>
          </div>
        )}
        {(data?.rows ?? []).map((r) => {
          const L = LEVEL[r.level];
          const pct = r.dayLimit ? Math.min(100, (r.today / r.dayLimit) * 100) : 0;
          return (
            <div key={r.model} className="rounded-2xl bg-mist px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[15px] font-semibold text-ink">{r.role}</p>
                <p className={cn("shrink-0 text-[14px] font-semibold tabular-nums", L.text)}>
                  {r.left !== undefined ? (
                    <>
                      {r.left} left<span className="font-medium text-muted"> of {r.dayLimit}</span>
                    </>
                  ) : (
                    <>
                      {r.today}
                      <span className="font-medium text-muted"> used today</span>
                    </>
                  )}
                </p>
              </div>
              <p className="mt-0.5 font-mono text-[11.5px] text-muted">{r.model}</p>
              {r.dayLimit !== undefined && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.08]">
                  <div className={cn("h-full rounded-full transition-[width]", L.bar)} style={{ width: `${pct}%` }} />
                </div>
              )}
              <p className={cn("mt-1.5 text-[12.5px]", r.level === "ok" ? "text-muted" : L.text)}>
                {r.left !== undefined && `${r.today} used · `}
                {status(r)}
                {r.minLimit !== undefined && ` · ${r.lastMinute}/${r.minLimit} this minute`}
              </p>
            </div>
          );
        })}
        <p className="px-1 pt-1 text-[12.5px] leading-relaxed text-muted">
          Amber at 80% of a limit. At a limit, FieldNote stops sending requests to that model and tells the technician when to try again; voice notes
          still save. Gemini&apos;s daily quota resets at midnight California time; FieldNote&apos;s counts also start again after a deploy. Google
          doesn&apos;t report remaining quota to apps, so &ldquo;left&rdquo; is FieldNote&apos;s own count against the limits set with GEMINI_LIMITS.
        </p>
      </div>
    </Sheet>
  );
}

/** Sidebar row (desktop). */
export function UsageButton() {
  const data = useUsage();
  const [open, setOpen] = useState(false);
  const L = LEVEL[data?.level ?? "ok"];
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[14px] font-medium text-muted transition hover:bg-mist hover:text-ink"
      >
        <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", L.tile)} aria-hidden>
          <Icon icon={GaugeIcon} size={14} />
        </span>
        <span className="truncate">
          Gemini usage · <span className={cn("font-semibold", L.text)}>{data ? L.word : "…"}</span>
        </span>
      </button>
      <UsageSheet open={open} onClose={() => setOpen(false)} data={data} />
    </>
  );
}

/** Menu row (phone). The sheet is rendered outside the menu (UsageSheetFor), since the menu closes on tap. */
export function UsageMenuRow({ onClick }: { onClick: () => void }) {
  const data = useUsage();
  const L = LEVEL[data?.level ?? "ok"];
  const busiest = data?.rows.filter((r) => r.dayLimit).sort((a, b) => b.today / b.dayLimit! - a.today / a.dayLimit!)[0];
  return (
    <SheetButton
      icon={<Icon icon={GaugeIcon} size={17} />}
      iconClass={L.tile}
      title={`Gemini usage: ${data ? L.word : "…"}`}
      sub={busiest ? `${busiest.role}: ${busiest.left} of ${busiest.dayLimit} left · resets ${clock(busiest.resetsAt)}` : "Requests per model, against the limits"}
      onClick={onClick}
    />
  );
}

export function UsageSheetFor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useUsage();
  return <UsageSheet open={open} onClose={onClose} data={data} />;
}
