"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { applianceIcon } from "@/components/appliance";
import { SparklesIcon } from "@/components/icons/sparkles";
import { Icon } from "@/components/Icon";
import { usePoll } from "@/hooks/usePoll";
import type { combinedView, ToolboxMove, ToolboxPart, ToolboxView } from "@/lib/toolbox";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";
import { locationLabel, useLocations } from "../location";
import { pinHeaders, usePin } from "../pin";
import { Page, PageHeader } from "../ui";
import { AddPartsSheet, NewPartSheet, NewToolboxSheet, PriceSheet } from "./forms";
import { matchesAll, SearchBar, searchWords } from "@/components/SearchBar";
import { Sheet } from "@/components/Sheet";

type Combined = Awaited<ReturnType<typeof combinedView>>;
type Box = Combined["toolboxes"][number];
type Filter = "all" | "restock" | "jobs";

const GROUPS = [
  { id: "ac", name: "AC" },
  { id: "refrigerator", name: "Fridge" },
  { id: "washing_machine", name: "Washing machine" },
];

/**
 * Stock, for the supervisor: one table, parts down the side and every place stock is
 * kept across (store rooms first, then toolboxes), with the total at the end. Pick one
 * (tab or column) to see it alone and add to it. Activity alongside. New stock comes in
 * from a bill (AI) or by hand. Follows the location picker.
 */
export default function StockPage() {
  return (
    <Suspense>
      <Toolboxes />
    </Suspense>
  );
}

function Toolboxes() {
  const pin = usePin();
  const router = useRouter();
  const params = useSearchParams();
  const box = params.get("box") ?? "all";
  // Coming back from "Add from a bill": what was added.
  const added = params.get("added");
  const { location, locations } = useLocations();
  const { data, reload } = usePoll<Combined>(`/api/toolbox?team=${encodeURIComponent(location)}`, 4000, { headers: pinHeaders(pin) });
  const one = usePoll<ToolboxView>(box === "all" ? null : `/api/toolbox?id=${encodeURIComponent(box)}`, 4000, { headers: pinHeaders(pin) });
  const team = usePoll<{ team: { id: string; name: string; team?: string; toolbox?: string | null }[] }>("/api/team", 10_000, { headers: pinHeaders(pin) });
  const [sheet, setSheet] = useState<null | "add" | "part" | "box">(null);
  const [activityOpen, setActivityOpen] = useState(false);
  const [pricing, setPricing] = useState<ToolboxPart | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const boxes = data?.toolboxes ?? [];
  const rooms = boxes.filter((b) => b.kind === "store");
  const kits = boxes.filter((b) => b.kind !== "store");
  // A toolbox from another location (after switching): back to all of them.
  const picked = box !== "all" && data && !boxes.some((b) => b.id === box) ? "all" : box;
  const current = boxes.find((b) => b.id === picked);
  const single = picked !== "all" && one.data && "parts" in one.data && one.data.toolbox.id === picked ? one.data : null;
  const v = picked === "all" ? data?.combined : single;
  const pick = (id: string) => router.replace(id === "all" ? "/supervisor/stock" : `/supervisor/stock?box=${id}`, { scroll: false });
  const done = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
    void reload();
    void one.reload();
    void team.reload();
  };

  // Search: part name, short name, code, appliance, or a job it's for.
  const words = searchWords(query);
  const APPL: Record<string, string> = { ac: "AC air conditioner", refrigerator: "fridge refrigerator", washing_machine: "washing machine washer" };
  const parts = (v?.parts ?? [])
    .filter((p) => (filter === "restock" ? p.state !== "ok" : filter === "jobs" ? p.forJobs.length > 0 : true))
    .filter((p) => matchesAll(words, p.name, p.short, p.sku, APPL[p.appliance], ...p.forJobs.map((j) => `#${j.number}`)));
  const counts = {
    all: v?.parts.length ?? 0,
    restock: v?.parts.filter((p) => p.state !== "ok").length ?? 0,
    jobs: v?.parts.filter((p) => p.forJobs.length).length ?? 0,
  };

  const adders = (
    <>
      <Link href="/supervisor/stock/receive" className={cn(ghost, "col-span-2 border-transparent bg-ink text-white hover:bg-ink/90")}>
        <Icon icon={SparklesIcon} size={16} /> Add from a bill
      </Link>
      <button type="button" onClick={() => setSheet("part")} className={ghost}>
        + New part
      </button>
      <button type="button" onClick={() => setSheet("box")} className={ghost}>
        + New toolbox
      </button>
    </>
  );

  return (
    <Page wide>
      <PageHeader
        title="Stock"
        sub={
          data
            ? `${rooms.length} store room${rooms.length === 1 ? "" : "s"} · ${kits.length} toolbox${kits.length === 1 ? "" : "es"} · ${locationLabel(location)}`
            : "Loading…"
        }
        actions={<div className="hidden gap-2 md:flex">{adders}</div>}
      />
      <div className="mt-4 grid grid-cols-2 gap-2 md:hidden">{adders}</div>

      {/* Which toolbox: all of them, or one. */}
      <nav className="-mx-4 mt-6 flex gap-1 overflow-x-auto border-b border-ink/[0.07] px-4 md:mx-0 md:px-0" aria-label="Toolbox">
        {[
          { id: "all", name: "All stock", sub: "" },
          ...boxes.map((b) => ({
            id: b.id,
            name: b.kind === "store" ? (location === "all" ? b.name : "Store room") : b.name,
            sub: b.people.map((p) => p.name).join(", "),
          })),
        ].map((t) => {
          const on = picked === t.id;
          const b = boxes.find((x) => x.id === t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => pick(t.id)}
              aria-current={on ? "page" : undefined}
              className={cn(
                "relative flex min-h-12 shrink-0 items-center gap-2 px-3 text-[14px] font-semibold whitespace-nowrap transition",
                on ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              {b?.kind === "store" && <span className="grid h-5 w-5 place-items-center rounded-md bg-ink text-[10px] font-bold text-white">S</span>}
              {t.name}
              {t.sub && <span className="font-normal text-muted">· {t.sub}</span>}
              {!!b?.totals.out && <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-label={`${b.totals.out} out`} />}
              {on && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-ink" />}
            </button>
          );
        })}
      </nav>

      {added && (
        <div role="status" className="mt-4 flex items-center gap-3 rounded-2xl bg-done-bg px-4 py-3 text-[14px] font-semibold text-done">
          <span className="flex-1">✓ {added}</span>
          <button type="button" onClick={() => pick(picked)} className="text-[13px] text-done/80 hover:text-done">
            Dismiss
          </button>
        </div>
      )}

      {/* One toolbox: who has it, and the way to fill it. */}
      {current && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-muted">
            <span className="font-semibold text-ink">{current.name}</span> ·{" "}
            {current.kind === "store" ? `Where ${current.area}'s stock is kept until it goes into a toolbox` : `${current.area} · ${current.people.map((p) => p.name).join(", ") || "No one carries it"}`}
          </p>
          <button type="button" onClick={() => setSheet("add")} className="min-h-10 rounded-full bg-ink px-4 text-[14px] font-semibold text-white transition active:scale-[0.97]">
            {current.kind === "store" ? "+ Add stock" : "+ Fill from store room"}
          </button>
        </div>
      )}

      {v ? (
        <>
          <Stats v={v} single={!!current} />
          <div className="mt-6">
            <section className="min-w-0 rounded-[24px] border border-ink/[0.06] bg-white shadow-[0_18px_40px_-32px_rgba(15,15,23,0.4)]">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
                <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Stock</h2>
                <ActivityButton v={v} onClick={() => setActivityOpen(true)} />
                <SearchBar className="order-last w-full md:order-none md:w-auto md:flex-1 md:max-w-xs" value={query} onChange={setQuery} placeholder="Search parts" label="Search parts" />
                <div className="flex gap-1 rounded-full bg-mist p-1" role="tablist" aria-label="Show">
                  {(
                    [
                      ["all", "All"],
                      ["restock", "Needs restock"],
                      ["jobs", "For open jobs"],
                    ] as const
                  ).map(([id, name]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={filter === id}
                      onClick={() => setFilter(id)}
                      className={cn("min-h-8 rounded-full px-3 text-[12px] font-semibold transition", filter === id ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink")}
                    >
                      {name} <span className="tabular-nums opacity-60">{counts[id]}</span>
                    </button>
                  ))}
                </div>
              </div>
              {words.length > 0 && !parts.length && <p className="px-5 pb-4 text-sm text-muted">No parts match “{query.trim()}”.</p>}
              {current ? <SingleTable parts={parts} onPart={setPricing} /> : <MatrixTable parts={parts} boxes={boxes} onBox={pick} onPart={setPricing} />}
              <p className="border-t border-ink/[0.06] px-5 py-3 text-[12px] text-muted">
                Tap a part to change its price.{current ? "" : " Tap a column to see that store room or toolbox alone."}
              </p>
            </section>
          </div>
          <Sheet open={activityOpen} onClose={() => setActivityOpen(false)} title="Activity" subtitle={current ? current.name : "Every store room and toolbox"} label="Stock activity">
            <ActivityPanel v={v} combined={!current} />
          </Sheet>
        </>
      ) : (
        <p className="py-20 text-center text-[14px] text-muted">Loading stock…</p>
      )}

      {notice && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-4 py-2.5 text-[14px] font-semibold text-white shadow-lg md:bottom-8">
          {notice}
        </div>
      )}
      <AddPartsSheet open={sheet === "add"} onClose={() => setSheet(null)} box={current ?? null} boxes={boxes} onDone={done} />
      <NewPartSheet open={sheet === "part"} onClose={() => setSheet(null)} boxes={boxes} onDone={done} />
      <NewToolboxSheet
        open={sheet === "box"}
        onClose={() => setSheet(null)}
        locations={locations.map((l) => l.name)}
        defaultLocation={location === "all" ? undefined : location}
        technicians={team.data?.team ?? []}
        onDone={(msg, id) => {
          done(msg);
          pick(id);
        }}
      />
      <PriceSheet part={pricing} onClose={() => setPricing(null)} onDone={done} />
    </Page>
  );
}

const ghost =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-ink/10 bg-white px-4 text-[14px] font-semibold text-ink transition hover:bg-mist active:scale-[0.98]";

/** Four numbers in one strip. */
function Stats({ v, single }: { v: ToolboxView; single: boolean }) {
  const restock = v.totals.out + v.totals.low;
  const items = [
    { k: "Parts on hand", val: inr(v.totals.valueInr), sub: `${v.totals.units} units` },
    { k: "Used today", val: inr(v.totals.usedToday), sub: "on bills sent" },
    {
      k: "Needs restocking",
      val: String(restock),
      sub: single ? `${v.totals.out} out · ${v.totals.low} low` : `${v.totals.out} out everywhere`,
      tone: restock ? "text-danger" : undefined,
    },
    { k: "On hold", val: String(v.totals.onHold), sub: "waiting on bills", tone: v.totals.onHold ? "text-offline" : undefined },
  ];
  return (
    <div className="mt-5 grid grid-cols-2 overflow-hidden rounded-[24px] border border-ink/[0.06] bg-white md:grid-cols-4">
      {items.map((s, i) => (
        <div key={s.k} className={cn("px-5 py-4", i % 2 === 1 && "border-l border-ink/[0.06]", i >= 2 && "border-t border-ink/[0.06] md:border-t-0", i === 2 && "md:border-l")}>
          <p className="text-[12px] font-medium text-muted">{s.k}</p>
          <p className={cn("mt-1 text-[22px] leading-none font-semibold tracking-[-0.02em] tabular-nums", s.tone)}>{s.val}</p>
          <p className="mt-1.5 text-[12px] text-muted">{s.sub}</p>
        </div>
      ))}
    </div>
  );
}

/** A count in a cell: red when out, amber at one, plain otherwise. */
function Qty({ n, big }: { n: number; big?: boolean }) {
  return (
    <span
      className={cn(
        "inline-grid min-w-9 place-items-center rounded-lg px-1.5 py-1 font-semibold tabular-nums",
        big ? "text-[14px]" : "text-[13px]",
        n <= 0 ? "bg-danger-bg text-danger" : n === 1 ? "bg-offline-bg text-offline" : "text-ink",
      )}
    >
      {n}
    </span>
  );
}

function PartCell({ p }: { p: ToolboxPart }) {
  const held = p.onHold.reduce((s, h) => s + h.qty, 0);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-pastel text-signal">
        <Icon icon={applianceIcon(p.appliance)} size={15} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-semibold">{p.name}</span>
        <span className="block truncate text-[12px] text-muted">
          {inr(p.priceInr)}
          {p.forJobs.length > 0 && ` · for ${p.forJobs.map((j) => `#${j.number}`).join(", ")}`}
          {held > 0 && <span className="font-semibold text-offline"> · {held} on hold</span>}
        </span>
      </span>
    </span>
  );
}

const groupsOf = (parts: ToolboxPart[]) =>
  GROUPS.map((g) => ({ ...g, parts: parts.filter((p) => p.appliance === g.id).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.parts.length);

const th = "bg-[#F7F8FD] px-3 py-2.5 text-left text-[12px] font-semibold whitespace-nowrap text-muted";
const td = "px-3 py-2.5";

/** All toolboxes: a column each, then the total. The part column stays put when it scrolls sideways. */
function MatrixTable({ parts, boxes, onBox, onPart }: { parts: ToolboxPart[]; boxes: Box[]; onBox: (id: string) => void; onPart: (p: ToolboxPart) => void }) {
  if (!parts.length) return <Empty />;
  const cols = boxes.length + 3;
  return (
    <>
      <MatrixList parts={parts} boxes={boxes} onPart={onPart} />
      <MatrixGrid parts={parts} boxes={boxes} onBox={onBox} onPart={onPart} cols={cols} />
    </>
  );
}

/** Phones: a row per part, with each toolbox's count underneath. */
function MatrixList({ parts, boxes, onPart }: { parts: ToolboxPart[]; boxes: Box[]; onPart: (p: ToolboxPart) => void }) {
  return (
    <div className="md:hidden">
      {groupsOf(parts).map((g) => (
        <div key={g.id}>
          <p className="border-t border-ink/[0.06] px-5 pt-4 pb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{g.name}</p>
          {g.parts.map((p) => (
            <button key={p.sku} type="button" onClick={() => onPart(p)} className="block w-full border-t border-ink/[0.05] px-5 py-3 text-left active:bg-mist/60">
              <span className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <PartCell p={p} />
                </span>
                <span className="text-right">
                  <Qty n={p.qty} big />
                  <span className="block text-[11px] text-muted tabular-nums">{inr(p.valueInr)}</span>
                </span>
              </span>
              <span className="mt-2 ml-[42px] flex flex-wrap gap-1.5">
                {boxes.map((b) => {
                  const n = p.byBox?.find((x) => x.id === b.id)?.qty ?? 0;
                  return (
                    <span
                      key={b.id}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                        n <= 0 ? "bg-danger-bg text-danger" : n === 1 ? "bg-offline-bg text-offline" : "bg-mist text-ink/70",
                      )}
                    >
                      {b.kind === "store" ? "Store" : b.name.replace("Toolbox ", "Box ")}: {n}
                    </span>
                  );
                })}
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function MatrixGrid({ parts, boxes, onBox, onPart, cols }: { parts: ToolboxPart[]; boxes: Box[]; onBox: (id: string) => void; onPart: (p: ToolboxPart) => void; cols: number }) {
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[680px] table-fixed border-collapse">
        <thead>
          <tr className="border-y border-ink/[0.06]">
            <th className={cn(th, "sticky left-0 z-[1] w-[38%] pl-5")}>Part</th>
            {boxes.map((b) => (
              <th key={b.id} className={cn(th, "text-center", b.kind === "store" && "bg-[#EEF1FB]")}>
                <button type="button" onClick={() => onBox(b.id)} className="group inline-flex flex-col items-center rounded-lg px-1.5 py-0.5 hover:bg-white">
                  <span className="text-ink group-hover:text-signal">{b.kind === "store" ? "Store" : b.name.replace("Toolbox ", "Box ")}</span>
                  <span className="max-w-20 truncate text-[11px] font-normal">{b.kind === "store" ? b.area : b.people.map((p) => p.name).join(", ") || "—"}</span>
                </button>
              </th>
            ))}
            <th className={cn(th, "text-center")}>Total</th>
            <th className={cn(th, "pr-5 text-right")}>Value</th>
          </tr>
        </thead>
        <tbody>
          {groupsOf(parts).map((g) => (
            <Group key={g.id} name={g.name} cols={cols}>
              {g.parts.map((p) => (
                <tr key={p.sku} onClick={() => onPart(p)} className="cursor-pointer border-t border-ink/[0.05] transition hover:bg-mist/50">
                  <td className={cn(td, "sticky left-0 z-[1] bg-white pl-5")}>
                    <PartCell p={p} />
                  </td>
                  {boxes.map((b) => (
                    <td key={b.id} className={cn(td, "text-center", b.kind === "store" && "bg-mist/50")}>
                      <Qty n={p.byBox?.find((x) => x.id === b.id)?.qty ?? 0} />
                    </td>
                  ))}
                  <td className={cn(td, "text-center")}>
                    <Qty n={p.qty} big />
                  </td>
                  <td className={cn(td, "pr-5 text-right text-[13px] text-muted tabular-nums")}>{inr(p.valueInr)}</td>
                </tr>
              ))}
            </Group>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One toolbox: how many, a bar against a full box, and value. */
function SingleTable({ parts, onPart }: { parts: ToolboxPart[]; onPart: (p: ToolboxPart) => void }) {
  if (!parts.length) return <Empty />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-ink/[0.06]">
            <th className={cn(th, "pl-5")}>Part</th>
            <th className={cn(th, "text-center")}>In box</th>
            <th className={cn(th, "hidden sm:table-cell")}>Level</th>
            <th className={cn(th, "pr-5 text-right")}>Value</th>
          </tr>
        </thead>
        <tbody>
          {groupsOf(parts).map((g) => (
            <Group key={g.id} name={g.name} cols={4}>
              {g.parts.map((p) => (
                <tr key={p.sku} onClick={() => onPart(p)} className="cursor-pointer border-t border-ink/[0.05] transition hover:bg-mist/50">
                  <td className={cn(td, "pl-5")}>
                    <PartCell p={p} />
                  </td>
                  <td className={cn(td, "text-center")}>
                    <Qty n={p.qty} big />
                  </td>
                  <td className={cn(td, "hidden sm:table-cell")}>
                    <span className="flex gap-[3px]" aria-hidden>
                      {Array.from({ length: 4 }, (_, i) => (
                        <span key={i} className={cn("h-1.5 w-4 rounded-full", i < Math.min(p.qty, 4) ? (p.qty === 1 ? "bg-[#E8A23A]" : "bg-done") : "bg-ink/10")} />
                      ))}
                    </span>
                  </td>
                  <td className={cn(td, "pr-5 text-right text-[13px] text-muted tabular-nums")}>{inr(p.valueInr)}</td>
                </tr>
              ))}
            </Group>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Group({ name, cols, children }: { name: string; cols: number; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={cols} className="sticky left-0 px-5 pt-4 pb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">
          {name}
        </td>
      </tr>
      {children}
    </>
  );
}

function Empty() {
  return <p className="border-t border-ink/[0.06] px-5 py-12 text-center text-[14px] text-muted">Nothing here. Everything is stocked.</p>;
}

const clock = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

const moveText = (m: ToolboxMove, combined: boolean) =>
  [
    m.reason === "restock" ? (m.note ?? "New stock") : m.reason === "move" ? `${m.delta < 0 ? "To" : "From"} ${m.other ?? "another toolbox"}` : `#${m.jobNumber ?? "?"}${m.customer ? ` · ${m.customer}` : ""}`,
    combined ? m.box : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** Opens the activity: parts on hold for bills, then the latest stock changes. */
function ActivityButton({ v, onClick }: { v: ToolboxView; onClick: () => void }) {
  const holds = v.parts.reduce((n, p) => n + p.onHold.length, 0);
  const today = new Date().toDateString();
  const moves = v.moves.filter((m) => new Date(m.at).toDateString() === today).length;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-ink/[0.08] bg-white px-3 text-[13px] font-semibold text-ink transition hover:bg-mist md:order-last"
    >
      <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5M12 7v5l3 2" />
      </svg>
      Activity
      {holds > 0 ? (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-offline px-1.5 text-[11px] font-bold text-white" title={`${holds} on hold`}>
          {holds}
        </span>
      ) : moves > 0 ? (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-mist px-1.5 text-[11px] font-bold tabular-nums text-muted">{moves}</span>
      ) : null}
    </button>
  );
}

/** Bills holding parts, then the latest changes. */
function ActivityPanel({ v, combined }: { v: ToolboxView; combined: boolean }) {
  const holds = v.parts.flatMap((p) => p.onHold.map((h) => ({ ...h, p })));
  return (
    <div className="min-h-0 overflow-y-auto">
      {holds.length > 0 && (
        <>
          <p className="mt-1 mb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">On hold</p>
          <ul className="flex flex-col gap-2">
            {holds.map((h, i) => (
              <li key={`${h.p.sku}-${h.jobNumber}-${i}`} className="flex items-center gap-3 rounded-2xl bg-offline-bg/70 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">
                    {h.qty} × {h.p.name}
                  </span>
                  <span className="block text-[12px] text-offline">#{h.jobNumber} · {h.waiting ? "waiting for your OK" : "bill being sent"}</span>
                </span>
                <span className="text-[13px] font-semibold tabular-nums">{inr(h.qty * h.p.priceInr)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 mb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">Latest</p>
      {v.moves.length ? (
        <ul className="divide-y divide-ink/[0.05]">
          {v.moves.slice(0, 12).map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <span
                className={cn(
                  "grid h-8 min-w-8 place-items-center rounded-lg px-1 text-[12px] font-bold tabular-nums",
                  m.delta > 0 ? "bg-done-bg text-done" : m.reason === "job" ? "bg-mist text-ink" : "bg-pastel text-signal",
                )}
              >
                {m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold">{m.name}</span>
                <span className="block truncate text-[12px] text-muted">{moveText(m, combined)}</span>
              </span>
              <span className="text-[12px] text-muted tabular-nums">{clock(m.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-[13px] text-muted">Nothing used or added yet.</p>
      )}
    </div>
  );
}
