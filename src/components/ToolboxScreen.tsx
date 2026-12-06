"use client";

import { useState } from "react";
import type { ToolboxMove, ToolboxPart, ToolboxView } from "@/lib/toolbox";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";
import { applianceIcon } from "./appliance";
import { Icon } from "./Icon";
import { WrenchIcon } from "./icons/wrench";

/** A full toolbox holds about this many of a part; the little bar fills against it. */
const FULL = 4;

const dayOf = (iso: string) => {
  const d = new Date(iso);
  const t = new Date();
  const y = new Date(t);
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
};
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/**
 * The body of a toolbox page: value and stock health, then Parts / Activity.
 * Used for one toolbox (technician or supervisor) and for all of them added up
 * (`combined`: each part shows how many every toolbox holds).
 */
export function ToolboxScreen({
  v,
  mine,
  combined,
  onPart,
  actions,
}: {
  v: ToolboxView;
  mine?: boolean;
  combined?: boolean;
  /** Supervisor: tap a part to change it. */
  onPart?: (p: ToolboxPart) => void;
  /** Buttons under the summary (supervisor: add parts…). */
  actions?: React.ReactNode;
}) {
  const [tab, setTab] = useState<"parts" | "activity">("parts");
  return (
    <div className="flex flex-col gap-4">
      <Summary v={v} combined={combined} />
      {actions}
      {/* Stays in reach while the list scrolls. */}
      <div className="sticky top-2 z-10 flex gap-1 rounded-full border border-ink/[0.06] bg-white/85 p-1 shadow-[0_8px_24px_-16px_rgba(15,15,23,0.35)] backdrop-blur-xl" role="tablist" aria-label="Toolbox">
        {(["parts", "activity"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("min-h-10 flex-1 rounded-full text-[14px] font-semibold transition", tab === t ? "bg-ink text-white" : "text-muted hover:text-ink")}
          >
            {t === "parts" ? `Parts · ${v.parts.length}` : `Activity${v.moves.length ? ` · ${v.moves.length}` : ""}`}
          </button>
        ))}
      </div>
      <div role="tabpanel">{tab === "parts" ? <Parts v={v} mine={mine} combined={combined} onPart={onPart} /> : <Activity v={v} combined={combined} />}</div>
    </div>
  );
}

/** Value up top, then one bar for stock health: in stock, low, out. */
function Summary({ v, combined }: { v: ToolboxView; combined?: boolean }) {
  const n = v.parts.length || 1;
  const ok = v.parts.length - v.totals.out - v.totals.low;
  const segs = [
    { k: "In stock", n: ok, c: "bg-done" },
    { k: combined ? "Out somewhere" : "Low", n: v.totals.low, c: "bg-[#E8A23A]" },
    { k: combined ? "Out everywhere" : "Out", n: v.totals.out, c: "bg-danger" },
  ];
  return (
    <div className="rounded-[28px] border border-ink/[0.06] bg-white p-5 shadow-[0_18px_40px_-28px_rgba(15,15,23,0.35)]">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-muted">Parts on hand</p>
          <p className="mt-0.5 text-[34px] leading-none font-semibold tracking-[-0.035em] tabular-nums">{inr(v.totals.valueInr)}</p>
          <p className="mt-1.5 text-[13px] text-muted">
            {v.totals.units} units · {v.parts.length} kinds
          </p>
        </div>
        <div className="text-right">
          <p className="text-[13px] font-medium text-muted">Used today</p>
          <p className="text-[20px] font-semibold tabular-nums">{inr(v.totals.usedToday)}</p>
          {v.totals.onHold > 0 && <p className="mt-1 text-[12px] font-semibold text-offline">{v.totals.onHold} on hold</p>}
        </div>
      </div>
      <div className="mt-5 flex h-2.5 gap-[2px] overflow-hidden rounded-full" aria-hidden>
        {segs
          .filter((s) => s.n > 0)
          .map((s) => (
            <span key={s.k} className={cn("h-full", s.c)} style={{ width: `${(s.n / n) * 100}%` }} />
          ))}
      </div>
      <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        {segs.map((s) => (
          <span key={s.k} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2 w-2 rounded-full", s.c)} />
            <span className="font-semibold text-ink tabular-nums">{s.n}</span> {s.k.toLowerCase()}
          </span>
        ))}
      </p>
    </div>
  );
}

function Parts({ v, mine, combined, onPart }: { v: ToolboxView; mine?: boolean; combined?: boolean; onPart?: (p: ToolboxPart) => void }) {
  const forJobs = v.parts.filter((p) => p.forJobs.length);
  const restock = v.parts.filter((p) => !p.forJobs.length && p.state !== "ok");
  const fine = v.parts.filter((p) => !p.forJobs.length && p.state === "ok");
  const groups = [
    { title: mine ? "For your jobs" : "For open jobs", parts: forJobs },
    { title: "Needs restocking", parts: restock },
    { title: "In stock", parts: fine },
  ].filter((g) => g.parts.length);
  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="mb-2 flex items-baseline justify-between px-1 text-[14px] font-semibold">
            {g.title}
            <span className="text-[12px] font-medium text-muted">{g.parts.length}</span>
          </h2>
          <div className="overflow-hidden rounded-3xl border border-ink/[0.06] bg-white">
            {g.parts.map((p, i) => (
              <PartRow key={p.sku} p={p} first={i === 0} combined={combined} onClick={onPart && (() => onPart(p))} />
            ))}
          </div>
        </section>
      ))}
      <p className="px-1 text-[12px] leading-snug text-muted">
        Parts come off when a bill goes out. A bill waiting for the supervisor&apos;s OK keeps its parts on hold.
      </p>
    </div>
  );
}

function PartRow({ p, first, combined, onClick }: { p: ToolboxPart; first: boolean; combined?: boolean; onClick?: () => void }) {
  const held = p.onHold.reduce((s, h) => s + h.qty, 0);
  const out = p.state === "out";
  const Row = onClick ? "button" : "div";
  return (
    <Row
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn("flex w-full items-center gap-3 px-4 py-3.5 text-left", !first && "border-t border-ink/[0.06]", onClick && "transition hover:bg-mist/60 active:bg-mist")}
    >
      <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", out ? "bg-mist text-muted" : "bg-pastel text-signal")}>
        <Icon icon={applianceIcon(p.appliance)} size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px] font-semibold", out && "text-ink/60")}>{p.name}</span>
        <span className="block truncate text-[12px] text-muted">
          {inr(p.priceInr)} each
          {p.forJobs.length > 0 && <> · for {p.forJobs.map((j) => `#${j.number}`).join(", ")}</>}
        </span>
        {combined && p.byBox && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {p.byBox.map((b) => (
              <span
                key={b.id}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                  b.qty <= 0 ? "bg-danger-bg text-danger" : b.qty <= 1 ? "bg-offline-bg text-offline" : "bg-mist text-ink/70",
                )}
              >
                {b.name.replace("Toolbox ", "Box ")} · {b.qty}
              </span>
            ))}
          </span>
        )}
        {held > 0 && (
          <span className="mt-1.5 inline-flex rounded-full bg-offline-bg px-2 py-0.5 text-[11px] font-semibold text-offline">
            {held} on hold · {p.onHold.map((h) => `#${h.jobNumber}${h.waiting ? " awaiting OK" : ""}`).join(", ")}
          </span>
        )}
      </span>
      <span className="flex w-16 shrink-0 flex-col items-end gap-1.5" aria-label={out ? "Out of stock" : `${p.qty} left`}>
        <span className={cn("text-[15px] leading-none font-semibold tabular-nums", out ? "text-danger" : p.state === "low" ? "text-offline" : "text-ink")}>
          {out ? "Out" : `${p.qty} left`}
        </span>
        {!combined && (
          <span className="flex gap-[3px]" aria-hidden>
            {Array.from({ length: FULL }, (_, i) => (
              <span
                key={i}
                className={cn("h-1.5 w-2.5 rounded-full", i < Math.min(p.qty, FULL) ? (p.state === "low" ? "bg-[#E8A23A]" : "bg-done") : out ? "bg-danger/20" : "bg-ink/10")}
              />
            ))}
          </span>
        )}
        <span className="text-[11px] text-muted tabular-nums">{inr(p.valueInr)}</span>
      </span>
    </Row>
  );
}

/** Bills waiting first (parts held), then what came off, by day. */
function Activity({ v, combined }: { v: ToolboxView; combined?: boolean }) {
  const holds = v.parts.flatMap((p) => p.onHold.map((h) => ({ ...h, p })));
  const days = new Map<string, ToolboxMove[]>();
  for (const m of v.moves) days.set(dayOf(m.at), [...(days.get(dayOf(m.at)) ?? []), m]);

  if (!holds.length && !v.moves.length)
    return (
      <div className="rounded-3xl border border-ink/[0.06] bg-white px-6 py-12 text-center">
        <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-mist text-muted">
          <Icon icon={WrenchIcon} size={20} />
        </span>
        <p className="text-[15px] font-semibold">Nothing used yet</p>
        <p className="mt-1 text-[13px] text-muted">Parts on a bill show up here once it goes out.</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      {holds.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-[14px] font-semibold">On hold</h2>
          <div className="overflow-hidden rounded-3xl border border-offline/20 bg-offline-bg/60">
            {holds.map((h, i) => (
              <div key={`${h.p.sku}-${h.jobNumber}-${i}`} className={cn("flex items-center gap-3 px-4 py-3.5", i > 0 && "border-t border-offline/15")}>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-offline">
                  <Icon icon={applianceIcon(h.p.appliance)} size={19} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{h.p.name}</span>
                  <span className="block text-[12px] text-offline">
                    #{h.jobNumber} · {h.waiting ? "waiting for approval" : "bill being sent"}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-[15px] font-semibold tabular-nums">×{h.qty}</span>
                  <span className="block text-[12px] text-muted tabular-nums">{inr(h.qty * h.p.priceInr)}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {[...days].map(([day, moves]) => (
        <section key={day}>
          <h2 className="mb-2 flex items-baseline justify-between px-1 text-[14px] font-semibold">
            {day}
            <span className="text-[12px] font-medium text-muted tabular-nums">{inr(moves.filter((m) => m.reason === "job" && m.delta < 0).reduce((s, m) => s + m.valueInr, 0))} used</span>
          </h2>
          <div className="overflow-hidden rounded-3xl border border-ink/[0.06] bg-white">
            {moves.map((m, i) => (
              <div key={m.id} className={cn("flex items-center gap-3 px-4 py-3.5", i > 0 && "border-t border-ink/[0.06]")}>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-mist text-ink/70">
                  <Icon icon={applianceIcon(m.appliance)} size={19} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{m.name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {[
                      m.reason === "restock"
                        ? "New stock added"
                        : m.reason === "move"
                          ? `Moved ${m.delta < 0 ? "to" : "from"} ${m.other ?? "another toolbox"}`
                          : `Used${m.jobNumber ? ` on #${m.jobNumber}` : ""}`,
                      m.customer,
                      combined ? [m.box, m.by].filter(Boolean).join(", ") : null,
                      clock(m.at),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="text-right">
                  <span className={cn("block text-[15px] font-semibold tabular-nums", m.delta > 0 && "text-done")}>
                    {m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}
                  </span>
                  <span className="block text-[12px] text-muted tabular-nums">{inr(m.valueInr)}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
