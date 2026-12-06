import { getStore } from "./store";
import type { ApplianceType, CatalogueItem, StockLedgerRow, Technician, Toolbox } from "./types";
import { ToolError } from "./closeout";
import { newId, nowIso } from "./util";

/**
 * How stock gets into toolboxes (bills take it out, in closeout.ts): restock from new
 * stock, move between toolboxes, add a part to the catalogue, set up a new toolbox.
 * Every change is a ledger row, so it shows in the toolbox's Activity.
 */

type Item = { sku: string; qty: number };

const ledger = (toolboxId: string, sku: string, delta: number, reason: StockLedgerRow["reason"], otherToolboxId?: string, note?: string): StockLedgerRow => ({
  id: newId("sl"),
  toolboxId,
  sku,
  delta,
  jobId: "",
  reason,
  ...(otherToolboxId ? { otherToolboxId } : {}),
  ...(note ? { note } : {}),
  idempotencyKey: newId("op"),
  at: nowIso(),
});

/** New stock in (bought): into a store room or straight into a toolbox. */
export async function restock(toolboxId: string, items: Item[], note?: string) {
  const store = await getStore();
  const wanted = items.filter((i) => i.qty > 0);
  if (!wanted.length) throw new ToolError("Nothing to add");
  return store.transaction(async (tx) => {
    // All reads before any write (Firestore transactions require it).
    const box = await tx.get<Toolbox>("toolboxes", toolboxId);
    if (!box) throw new ToolError("Toolbox not found");
    const known = await Promise.all(wanted.map((i) => tx.get<CatalogueItem>("catalogue", i.sku)));
    const missing = wanted.find((_, k) => !known[k]);
    if (missing) throw new ToolError(`Unknown part ${missing.sku}`);
    const stock = { ...box.stock };
    for (const i of wanted) {
      stock[i.sku] = (stock[i.sku] ?? 0) + i.qty;
      const row = ledger(toolboxId, i.sku, i.qty, "restock", undefined, note);
      tx.set("stockLedger", row.id, row as never);
    }
    tx.update("toolboxes", toolboxId, { stock, updatedAt: nowIso() });
    return { stock };
  });
}

/** Parts from one toolbox to another: one goes down, the other up, together. */
export async function transfer(fromId: string, toId: string, items: Item[]) {
  if (fromId === toId) throw new ToolError("Pick a different toolbox");
  const store = await getStore();
  const wanted = items.filter((i) => i.qty > 0);
  if (!wanted.length) throw new ToolError("Nothing to move");
  return store.transaction(async (tx) => {
    const [from, to] = await Promise.all([tx.get<Toolbox>("toolboxes", fromId), tx.get<Toolbox>("toolboxes", toId)]);
    if (!from || !to) throw new ToolError("Toolbox not found");
    const a = { ...from.stock };
    const b = { ...to.stock };
    for (const i of wanted) {
      const have = a[i.sku] ?? 0;
      if (have < i.qty) throw new ToolError(`${from.name} only has ${have} of that part`);
      a[i.sku] = have - i.qty;
      b[i.sku] = (b[i.sku] ?? 0) + i.qty;
      const out = ledger(fromId, i.sku, -i.qty, "move", toId);
      const into = ledger(toId, i.sku, i.qty, "move", fromId);
      tx.set("stockLedger", out.id, out as never);
      tx.set("stockLedger", into.id, into as never);
    }
    const at = nowIso();
    tx.update("toolboxes", fromId, { stock: a, updatedAt: at });
    tx.update("toolboxes", toId, { stock: b, updatedAt: at });
    return { from: a, to: b };
  });
}

const slug = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 14) || "PART";

/**
 * A new part in the catalogue. The voice agent and bills pick it up straight away:
 * technicians can say its name or any of the other names. Starting stock is optional.
 */
export async function newPart(input: { name: string; short: string; priceInr: number; appliance: ApplianceType; aliases: string[]; stock?: Record<string, number> }) {
  const store = await getStore();
  const catalogue = await store.list<CatalogueItem>("catalogue");
  const short = input.short.trim().toLowerCase();
  const clash = catalogue.find((c) => [c.name, c.short, ...c.aliases].some((n) => n.toLowerCase() === short || n.toLowerCase() === input.name.trim().toLowerCase()));
  if (clash) throw new ToolError(`"${clash.name}" already uses that name`);
  let sku = `${slug(input.short)}-${input.appliance === "ac" ? "AC" : input.appliance === "refrigerator" ? "FR" : "WM"}`;
  while (catalogue.some((c) => c.sku === sku)) sku = `${sku}-${Math.floor(Math.random() * 90 + 10)}`;
  const item: CatalogueItem = {
    sku,
    name: input.name.trim(),
    short,
    aliases: [...new Set(input.aliases.map((a) => a.trim().toLowerCase()).filter(Boolean))],
    unitPriceInr: Math.round(input.priceInr),
    applianceTypes: [input.appliance],
  };
  await store.set("catalogue", sku, { ...item, id: sku } as never);
  for (const [box, qty] of Object.entries(input.stock ?? {})) if (qty > 0) await restock(box, [{ sku, qty }]);
  return item;
}

/** Change what a part costs. Bills already sent keep their price. */
export async function setPrice(sku: string, priceInr: number) {
  const store = await getStore();
  if (!(await store.get("catalogue", sku))) throw new ToolError("Unknown part");
  await store.update("catalogue", sku, { unitPriceInr: Math.round(priceInr) });
}

/**
 * A new toolbox at a location: empty, or a starter kit taken from that location's store
 * room (two of each part, one of the expensive ones, as far as the store room has them).
 * Hand it to people (they leave their old one).
 */
export async function newToolbox(input: { location: string; starter: boolean; people: string[] }) {
  const store = await getStore();
  const [boxes, catalogue] = await Promise.all([store.list<Toolbox>("toolboxes"), store.list<CatalogueItem>("catalogue")]);
  const num = Math.max(0, ...boxes.filter((b) => b.kind !== "store").map((b) => Number(b.id.replace(/\D/g, "")) || 0)) + 1;
  const area = input.location.trim().replace(/\s+/g, " ");
  const box: Toolbox = {
    id: `toolbox-${num}`,
    name: `Toolbox ${num}`,
    kind: "toolbox",
    area,
    stock: Object.fromEntries(catalogue.map((c) => [c.sku, 0])),
    updatedAt: nowIso(),
  };
  await store.set("toolboxes", box.id, box as never);
  if (input.starter) {
    const room = await ensureStore(area);
    const items = catalogue
      .map((c) => ({ sku: c.sku, qty: Math.min(c.unitPriceInr > 2000 ? 1 : 2, room.stock[c.sku] ?? 0) }))
      .filter((i) => i.qty > 0);
    if (items.length) await transfer(room.id, box.id, items);
  }
  for (const id of input.people) if (await store.get<Technician>("technicians", id)) await store.update("technicians", id, { toolboxId: box.id });
  return (await store.get<Toolbox>("toolboxes", box.id)) ?? box;
}

const placeId = (location: string) =>
  `store-${location
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/** The store room for a location, made (empty) the first time it's needed. */
export async function ensureStore(location: string): Promise<Toolbox> {
  const store = await getStore();
  const id = placeId(location);
  const have = await store.get<Toolbox>("toolboxes", id);
  if (have) return have;
  const room: Toolbox = { id, name: `${location} store room`, kind: "store", area: location, stock: {}, updatedAt: nowIso() };
  await store.set("toolboxes", id, room as never);
  return room;
}

/** Every location someone works at has a store room. */
export async function ensureStores() {
  const store = await getStore();
  const techs = await store.list<Technician>("technicians");
  for (const loc of new Set(techs.map((t) => t.team).filter(Boolean))) await ensureStore(loc);
}

export interface ReceiveLine {
  /** An existing part, or a new one to add to the catalogue. */
  sku?: string;
  newPart?: { name: string; short: string; priceInr: number; appliance: ApplianceType; aliases: string[] };
  qty: number;
  /** What it cost us each, from the bill. */
  costInr?: number;
}

/**
 * Stock from a supplier bill (read by AI or typed): new parts join the catalogue, every
 * line goes into one place (a store room, a toolbox, or a new toolbox), purchase costs
 * are remembered, and the bill is kept.
 */
export async function receiveStock(input: {
  destination: { kind: "place"; id: string } | { kind: "new_toolbox"; location: string; people: string[] };
  lines: ReceiveLine[];
  bill: { supplier?: string; billNo?: string; date?: string; source: "photo" | "voice" | "text" | "manual" };
}) {
  const store = await getStore();
  const lines = input.lines.filter((l) => l.qty > 0 && (l.sku || l.newPart));
  if (!lines.length) throw new ToolError("No lines to add");

  // Where it goes.
  const dest =
    input.destination.kind === "new_toolbox"
      ? await newToolbox({ location: input.destination.location, starter: false, people: input.destination.people })
      : await store.get<Toolbox>("toolboxes", input.destination.id);
  if (!dest) throw new ToolError("Pick where it goes");

  // New parts first, so every line has a sku.
  const items: { sku: string; qty: number; costInr?: number }[] = [];
  let added = 0;
  for (const l of lines) {
    let sku = l.sku;
    if (!sku && l.newPart) {
      sku = (await newPart({ ...l.newPart })).sku;
      added++;
    }
    if (sku) {
      const same = items.find((i) => i.sku === sku);
      if (same) same.qty += l.qty;
      else items.push({ sku, qty: l.qty, costInr: l.costInr });
    }
  }
  const note = ["Bill", input.bill.billNo, input.bill.supplier ? `· ${input.bill.supplier}` : ""].filter(Boolean).join(" ").trim();
  await restock(dest.id, items, note === "Bill" ? "From a bill" : note);
  for (const i of items) if (i.costInr && i.costInr > 0) await store.update("catalogue", i.sku, { costInr: Math.round(i.costInr) });

  const id = newId("pur");
  const totalInr = lines.reduce((s, l) => s + l.qty * (l.costInr ?? 0), 0);
  await store.set("purchases", id, {
    supplier: input.bill.supplier ?? "",
    billNo: input.bill.billNo ?? "",
    date: input.bill.date ?? "",
    source: input.bill.source,
    toolboxId: dest.id,
    items: items as never,
    totalInr,
    at: nowIso(),
  });
  return { purchaseId: id, toolbox: { id: dest.id, name: dest.name }, units: items.reduce((s, i) => s + i.qty, 0), newParts: added, totalInr };
}
