import { onJob } from "./crew";
import { getStore } from "./store";
import { ensureStores } from "./toolbox-admin";
import type { CatalogueItem, Customer, StockLedgerRow, Technician, Toolbox } from "./types";
import { listJobs } from "./jobs-list";

/** Low enough to restock soon. */
export const LOW_AT = 1;

export interface ToolboxPart {
  sku: string;
  name: string;
  short: string;
  priceInr: number;
  /** What it fits, for the row's icon. */
  appliance: string;
  /** Units in the toolbox right now. */
  qty: number;
  valueInr: number;
  state: "out" | "low" | "ok";
  /** Units on a bill that's waiting for the supervisor: they come off once it's approved and sent. */
  onHold: { qty: number; jobNumber: number; waiting: boolean }[];
  /** Open jobs (of anyone using this toolbox) on an appliance this part fits. */
  forJobs: { number: number; label: string }[];
  /** Combined view only: how many each toolbox holds. */
  byBox?: { id: string; name: string; qty: number }[];
}

export interface ToolboxMove {
  id: string;
  sku: string;
  short: string;
  name: string;
  appliance: string;
  delta: number;
  valueInr: number;
  jobNumber?: number;
  customer?: string;
  by?: string;
  /** Combined view only: which toolbox it came off. */
  box?: string;
  /** Used on a job, new stock in, or moved between toolboxes (`other` is the other end). */
  reason: "job" | "restock" | "move";
  other?: string;
  /** e.g. "Bill 4521 · Sri Sai Traders". */
  note?: string;
  at: string;
}

export type ToolboxView = NonNullable<Awaited<ReturnType<typeof toolboxView>>>;

/**
 * A toolbox as people see it: every part with its price and how many are left, what's
 * held for bills waiting on approval, which open jobs might need each part, and what
 * came off it lately. Stock itself only changes when a bill is committed (closeout.ts),
 * so this view is always the live state.
 */
export async function toolboxView(id: string) {
  const store = await getStore();
  const [toolbox, catalogue, ledger, techs, jobs, customers] = await Promise.all([
    store.get<Toolbox>("toolboxes", id),
    store.list<CatalogueItem>("catalogue"),
    store.list<StockLedgerRow>("stockLedger"),
    store.list<Technician>("technicians"),
    listJobs(store),
    store.list<Customer>("customers"),
  ]);
  if (!toolbox) return null;

  const people = techs.filter((t) => t.toolboxId === id);
  const ids = new Set(people.map((p) => p.id));
  const leadOf = new Map(techs.map((t) => [t.id, t]));
  // Jobs this toolbox serves: anyone using it is on the job.
  const open = jobs.filter((j) => j.status !== "closed" && [...ids].some((t) => onJob(j, t))).sort((a, b) => a.number - b.number);
  // Bills that take parts from this toolbox: the lead's toolbox is the one billed.
  const billed = jobs.filter((j) => leadOf.get(j.technicianId)?.toolboxId === id);
  const pending = billed.filter((j) => j.draft && !j.committedAt && j.status !== "closed");

  const parts: ToolboxPart[] = catalogue
    .map((c) => {
      const qty = toolbox.stock[c.sku] ?? 0;
      return {
        sku: c.sku,
        name: c.name,
        short: c.short,
        priceInr: c.unitPriceInr,
        appliance: c.applianceTypes[0] ?? "",
        qty,
        valueInr: qty * c.unitPriceInr,
        state: (qty <= 0 ? "out" : qty <= LOW_AT ? "low" : "ok") as ToolboxPart["state"],
        onHold: pending.flatMap((j) => (j.draft?.parts ?? []).filter((p) => p.sku === c.sku).map((p) => ({ qty: p.qty, jobNumber: j.number, waiting: j.draft?.approvalStatus === "pending" }))),
        forJobs: open.filter((j) => c.applianceTypes.includes(j.appliance.type)).map((j) => ({ number: j.number, label: j.appliance.label })),
      };
    })
    // Parts for today's jobs first, then the rest; out of stock before plenty within each.
    .sort((a, b) => Number(!a.forJobs.length) - Number(!b.forJobs.length) || a.qty - b.qty || a.short.localeCompare(b.short));

  const custName = new Map(customers.map((c) => [c.id, c.name]));
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const price = new Map(catalogue.map((c) => [c.sku, c]));
  const boxName = new Map((await store.list<Toolbox>("toolboxes")).map((b) => [b.id, b.name]));
  const moves: ToolboxMove[] = ledger
    .filter((r) => r.toolboxId === id)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 25)
    .map((r) => {
      const j = jobById.get(r.jobId);
      return {
        id: r.id,
        sku: r.sku,
        short: price.get(r.sku)?.short ?? r.sku,
        name: price.get(r.sku)?.name ?? r.sku,
        appliance: price.get(r.sku)?.applianceTypes[0] ?? "",
        delta: r.delta,
        valueInr: Math.abs(r.delta) * (price.get(r.sku)?.unitPriceInr ?? 0),
        jobNumber: j?.number,
        customer: j ? custName.get(j.customerId) : undefined,
        by: j ? leadOf.get(j.technicianId)?.name : undefined,
        reason: r.reason ?? "job",
        other: r.otherToolboxId ? boxName.get(r.otherToolboxId) : undefined,
        note: r.note,
        at: r.at,
      };
    });

  return {
    // Its location is where the people using it work (the stored area can be an older neighbourhood name).
    toolbox: { id: toolbox.id, name: toolbox.name, kind: toolbox.kind ?? "toolbox", area: people[0]?.team ?? toolbox.area, updatedAt: toolbox.updatedAt },
    people: people.map((p) => ({ id: p.id, name: p.name })),
    parts,
    totals: {
      units: parts.reduce((s, p) => s + p.qty, 0),
      valueInr: parts.reduce((s, p) => s + p.valueInr, 0),
      out: parts.filter((p) => p.state === "out").length,
      low: parts.filter((p) => p.state === "low").length,
      onHold: parts.reduce((s, p) => s + p.onHold.reduce((a, h) => a + h.qty, 0), 0),
      usedToday: moves.filter((m) => m.reason === "job" && m.delta < 0 && m.at.slice(0, 10) === new Date().toISOString().slice(0, 10)).reduce((s, m) => s + m.valueInr, 0),
    },
    moves,
  };
}

/**
 * Every toolbox at a location added up, for the supervisor: total parts and value, each
 * part's count across toolboxes with the split, and all activity in one list.
 * A part is "low" when any toolbox has run out of it, even if others still hold some.
 */
export async function combinedView(location = "all") {
  await ensureStores();
  const store = await getStore();
  const boxes = await store.list<Toolbox>("toolboxes");
  const views = (await Promise.all(boxes.map((b) => toolboxView(b.id))))
    .filter((v): v is ToolboxView => !!v)
    .filter((v) => location === "all" || v.toolbox.area === location)
    // Store rooms first, then toolboxes.
    .sort((a, b) => Number(a.toolbox.kind !== "store") - Number(b.toolbox.kind !== "store") || a.toolbox.name.localeCompare(b.toolbox.name, undefined, { numeric: true }));

  const bySku = new Map<string, ToolboxPart>();
  for (const v of views)
    for (const p of v.parts) {
      const cur = bySku.get(p.sku);
      const here = { id: v.toolbox.id, name: v.toolbox.name, qty: p.qty };
      if (!cur) bySku.set(p.sku, { ...p, onHold: [...p.onHold], forJobs: [...p.forJobs], byBox: [here] });
      else {
        cur.qty += p.qty;
        cur.valueInr += p.valueInr;
        cur.onHold.push(...p.onHold);
        for (const j of p.forJobs) if (!cur.forJobs.some((x) => x.number === j.number)) cur.forJobs.push(j);
        cur.byBox!.push(here);
      }
    }
  const parts = [...bySku.values()]
    .map((p) => ({ ...p, state: (p.qty <= 0 ? "out" : p.byBox!.some((b) => b.qty <= 0) ? "low" : "ok") as ToolboxPart["state"] }))
    .sort((a, b) => Number(!a.forJobs.length) - Number(!b.forJobs.length) || a.qty - b.qty || a.short.localeCompare(b.short));
  const moves = views
    .flatMap((v) => v.moves.map((m) => ({ ...m, box: v.toolbox.name })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 40);

  const combined: ToolboxView = {
    toolbox: { id: "all", name: "All stock", kind: "toolbox", area: location === "all" ? "All locations" : location, updatedAt: undefined },
    people: views.flatMap((v) => v.people),
    parts,
    totals: {
      units: parts.reduce((s, p) => s + p.qty, 0),
      valueInr: parts.reduce((s, p) => s + p.valueInr, 0),
      out: parts.filter((p) => p.state === "out").length,
      low: parts.filter((p) => p.state === "low").length,
      onHold: views.reduce((s, v) => s + v.totals.onHold, 0),
      usedToday: views.reduce((s, v) => s + v.totals.usedToday, 0),
    },
    moves,
  };
  return { combined, toolboxes: views.map((v) => ({ ...v.toolbox, people: v.people, totals: v.totals })) };
}
