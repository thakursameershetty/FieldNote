"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { usePoll } from "@/hooks/usePoll";
import type { combinedView, ToolboxMove, ToolboxView } from "@/lib/toolbox";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";
import { matchesAll, SearchBar, searchWords } from "@/components/SearchBar";
import { locationLabel, useLocations } from "../../location";
import { pinHeaders, usePin } from "../../pin";
import { Page, PageHeader } from "../../ui";
import { clock, moveText } from "../moves";

type Combined = Awaited<ReturnType<typeof combinedView>>;
type Kind = "all" | "job" | "restock" | "move";

const KINDS: [Kind, string][] = [
  ["all", "All"],
  ["job", "Used on jobs"],
  ["restock", "Added"],
  ["move", "Moved"],
];

/** Day headings for the list: Today, Yesterday, then the date. */
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export default function ActivityPage() {
  return (
    <Suspense>
      <Activity />
    </Suspense>
  );
}

/**
 * Everything that happened to stock: parts held for bills waiting on a decision, then every
 * change (used on a job, new stock in, moved between toolboxes), newest first, by day.
 * One store room or toolbox, or all of them.
 */
function Activity() {
  const pin = usePin();
  const router = useRouter();
  const params = useSearchParams();
  const box = params.get("box") ?? "all";
  const { location } = useLocations();
  const { data } = usePoll<Combined>(`/api/toolbox?team=${encodeURIComponent(location)}`, 4000, { headers: pinHeaders(pin) });
  const one = usePoll<ToolboxView>(box === "all" ? null : `/api/toolbox?id=${encodeURIComponent(box)}`, 4000, { headers: pinHeaders(pin) });
  const [kind, setKind] = useState<Kind>("all");
  const [query, setQuery] = useState("");

  const boxes = data?.toolboxes ?? [];
  const picked = box !== "all" && data && !boxes.some((b) => b.id === box) ? "all" : box;
  const current = boxes.find((b) => b.id === picked);
  const single = picked !== "all" && one.data && "parts" in one.data && one.data.toolbox.id === picked ? one.data : null;
  const v = picked === "all" ? data?.combined : single;
  const pick = (id: string) => router.replace(id === "all" ? "/supervisor/stock/activity" : `/supervisor/stock/activity?box=${id}`, { scroll: false });

  const words = searchWords(query);
  const holds = (v?.parts ?? []).flatMap((p) => p.onHold.map((h) => ({ ...h, p }))).filter((h) => matchesAll(words, h.p.name, h.p.short, `#${h.jobNumber}`));
  const moves = (v?.moves ?? [])
    .filter((m) => kind === "all" || m.reason === kind)
    .filter((m) => matchesAll(words, m.name, m.short, m.customer, m.box, m.other, m.note, m.jobNumber ? `#${m.jobNumber}` : ""));
  const counts: Record<Kind, number> = {
    all: v?.moves.length ?? 0,
    job: v?.moves.filter((m) => m.reason === "job").length ?? 0,
    restock: v?.moves.filter((m) => m.reason === "restock").length ?? 0,
    move: v?.moves.filter((m) => m.reason === "move").length ?? 0,
  };
  const byDay = moves.reduce<[string, ToolboxMove[]][]>((acc, m) => {
    const d = dayLabel(m.at);
    const last = acc[acc.length - 1];
    if (last && last[0] === d) last[1].push(m);
    else acc.push([d, [m]]);
    return acc;
  }, []);
  const usedToday = (v?.moves ?? []).filter((m) => m.reason === "job" && dayLabel(m.at) === "Today").reduce((s, m) => s + m.valueInr, 0);
  const addedToday = (v?.moves ?? []).filter((m) => m.reason === "restock" && dayLabel(m.at) === "Today").reduce((s, m) => s + m.delta, 0);

  return (
    <Page wide>
      <Link href={picked === "all" ? "/supervisor/stock" : `/supervisor/stock?box=${picked}`} className="mb-3 inline-flex min-h-9 w-fit items-center gap-1.5 text-[14px] font-semibold text-signal">
        <span aria-hidden>‹</span> Stock
      </Link>
      <PageHeader title="Stock activity" sub={`${current ? current.name : "Every store room and toolbox"} · ${locationLabel(location)}`} />

      {/* Which store room or toolbox */}
      <nav className="-mx-4 mt-6 flex gap-1 overflow-x-auto border-b border-ink/[0.07] px-4 md:mx-0 md:px-0" aria-label="Toolbox">
        {[{ id: "all", name: "All stock", sub: "" }, ...boxes.map((b) => ({ id: b.id, name: b.name, sub: b.people.map((p) => p.name).join(", ") }))].map((t) => {
          const on = picked === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => pick(t.id)}
              aria-current={on ? "page" : undefined}
              className={cn("relative flex min-h-12 shrink-0 items-center gap-2 px-3 text-[14px] font-semibold whitespace-nowrap transition", on ? "text-ink" : "text-muted hover:text-ink")}
            >
              {t.name}
              {t.sub && <span className="font-normal text-muted">· {t.sub}</span>}
              {on && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
            </button>
          );
        })}
      </nav>

      {v ? (
        <>
          <div className="mt-5 grid grid-cols-3 overflow-hidden rounded-[24px] border border-ink/[0.06] bg-white">
            {[
              ["Used on jobs today", inr(usedToday)],
              ["Added today", `${addedToday} unit${addedToday === 1 ? "" : "s"}`],
              ["On hold for bills", String(holds.length)],
            ].map(([k, val], i) => (
              <div key={k} className={cn("px-4 py-4 md:px-5", i > 0 && "border-l border-ink/[0.06]")}>
                <p className="text-[12px] text-muted md:text-[13px]">{k}</p>
                <p className={cn("mt-1 text-[20px] font-semibold tracking-[-0.02em] tabular-nums md:text-[24px]", k.startsWith("On hold") && holds.length > 0 && "text-offline")}>{val}</p>
              </div>
            ))}
          </div>

          {holds.length > 0 && (
            <section className="mt-6 rounded-[24px] border border-offline/20 bg-offline-bg/50 p-4 md:p-5">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-offline">On hold · waiting on bills</h2>
              <ul className="mt-3 flex flex-col gap-2">
                {holds.map((h, i) => (
                  <li key={`${h.p.sku}-${h.jobNumber}-${i}`} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">
                        {h.qty} × {h.p.name}
                      </span>
                      <span className="block text-[13px] text-offline">
                        Job #{h.jobNumber} · {h.waiting ? "waiting for your OK" : "bill being sent"}
                      </span>
                    </span>
                    <span className="text-[15px] font-semibold tabular-nums">{inr(h.qty * h.p.priceInr)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-6 rounded-[24px] border border-ink/[0.06] bg-white shadow-[0_18px_40px_-32px_rgba(15,15,23,0.4)]">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
              <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Changes</h2>
              <SearchBar className="order-last w-full md:order-none md:w-auto md:max-w-xs md:flex-1" value={query} onChange={setQuery} placeholder="Search part, job #, customer" label="Search activity" />
              <div className="flex gap-1 overflow-x-auto rounded-full bg-mist p-1" role="tablist" aria-label="Show">
                {KINDS.map(([id, name]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={kind === id}
                    onClick={() => setKind(id)}
                    className={cn("min-h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold whitespace-nowrap transition", kind === id ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink")}
                  >
                    {name} <span className="tabular-nums opacity-60">{counts[id]}</span>
                  </button>
                ))}
              </div>
            </div>
            {byDay.length ? (
              byDay.map(([day, list]) => (
                <div key={day}>
                  <p className="border-t border-ink/[0.06] bg-mist/40 px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{day}</p>
                  <ul className="divide-y divide-ink/[0.05]">
                    {list.map((m) => (
                      <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                        <span
                          className={cn(
                            "grid h-9 min-w-9 place-items-center rounded-xl px-1.5 text-[13px] font-bold tabular-nums",
                            m.delta > 0 ? "bg-done-bg text-done" : m.reason === "job" ? "bg-mist text-ink" : "bg-pastel text-signal",
                          )}
                        >
                          {m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold">{m.name}</span>
                          <span className="block truncate text-[13px] text-muted">
                            {m.reason === "job" ? "Used on a job" : m.reason === "restock" ? "Added" : "Moved"} · {moveText(m, !current)}
                            {m.by ? ` · ${m.by}` : ""}
                          </span>
                        </span>
                        <span className="hidden text-[14px] font-semibold tabular-nums text-ink/80 sm:block">{inr(m.valueInr)}</span>
                        <span className="w-16 text-right text-[12px] text-muted tabular-nums">{clock(m.at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            ) : (
              <p className="border-t border-ink/[0.06] px-5 py-10 text-center text-[14px] text-muted">
                {words.length || kind !== "all" ? "Nothing matches." : "Nothing used or added yet. Bills and new stock show up here."}
              </p>
            )}
            <p className="border-t border-ink/[0.06] px-5 py-3 text-[12px] text-muted">Shows up to the last {current ? "25 changes in this toolbox" : "40 changes across all stock"}.</p>
          </section>
        </>
      ) : (
        <p className="py-20 text-center text-[14px] text-muted">Loading activity…</p>
      )}
    </Page>
  );
}
