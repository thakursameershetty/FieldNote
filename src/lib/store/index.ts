import seed from "../../../seed/demo.json";
import { MemoryStore } from "./memory";
import type { Collection, DataStore, Doc } from "./types";

export type { DataStore, Collection } from "./types";

const g = globalThis as unknown as { __fieldnoteStore?: DataStore; __fieldnoteSeeded?: Promise<void>; __fieldnoteToolboxes2?: Promise<void> };

function minutesAgo(m?: number) {
  return new Date(Date.now() - (m ?? 0) * 60_000).toISOString();
}

/** Turn seed/demo.json into collection → id → document. */
export function buildSeed(): Partial<Record<Collection, Record<string, Doc>>> {
  const byId = <T extends { id: string }>(rows: T[]) =>
    Object.fromEntries(rows.map((r) => [r.id, r as unknown as Doc]));
  const now = new Date().toISOString();
  return {
    technicians: byId(seed.technicians),
    toolboxes: byId(seed.toolboxes.map((v) => ({ ...v, updatedAt: now }))),
    catalogue: Object.fromEntries(seed.catalogue.map((c) => [c.sku, { ...c, id: c.sku }])),
    customers: byId(seed.customers),
    jobs: byId(
      seed.jobs.map(({ minutesAgoCreated, ...j }) => ({
        ...j,
        createdAt: minutesAgo((minutesAgoCreated as number | undefined) ?? 60),
        transcript: [],
      })),
    ),
    // No seeded requests: one appears only when a technician sends it.
    approvals: {},
    settings: {
      economics: seed.settings.economics,
      guardrails: seed.settings.guardrails,
      session: seed.settings.session,
      labour: seed.labourDefaults,
      business: seed.business,
    },
  };
}

function create(): DataStore {
  if (process.env.DATA_BACKEND === "firestore") {
    // Imported lazily so memory mode never loads firebase-admin.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { FirestoreStore } = require("./firestore") as typeof import("./firestore");
    return new FirestoreStore();
  }
  return new MemoryStore();
}

export async function getStore(): Promise<DataStore> {
  if (!g.__fieldnoteStore) g.__fieldnoteStore = create();
  const store = g.__fieldnoteStore;
  if (store.kind === "memory" && !g.__fieldnoteSeeded) {
    g.__fieldnoteSeeded = store.replaceAll(buildSeed());
  }
  await g.__fieldnoteSeeded;
  if (store.kind === "memory" && !g.__fieldnoteToolboxes2) g.__fieldnoteToolboxes2 = migrateVans(store);
  await g.__fieldnoteToolboxes2;
  return store;
}

/**
 * A server that was already running when "vans" became "toolboxes" still holds the old
 * names in memory: move them over once, so nobody has to reset the demo and lose chats.
 */
async function migrateVans(store: DataStore) {
  // Names from before the rename ("Van 3" → "Toolbox 3").
  for (const b of await store.list<Doc & { id: string; name?: string }>("toolboxes"))
    if (b.name?.startsWith("Van ")) await store.update("toolboxes", b.id, { name: b.name.replace(/^Van /, "Toolbox ") });
  if ((await store.list("toolboxes")).length) return;
  const old = await store.list<Doc & { id: string }>("vans" as Collection);
  const id = (v: unknown) => String(v ?? "").replace(/^van-/, "toolbox-");
  for (const v of old) await store.set("toolboxes", id(v.id), { ...v, name: String(v.name ?? "").replace(/^Van /, "Toolbox ") });
  for (const t of await store.list<Doc & { id: string; vanId?: string; toolboxId?: string }>("technicians"))
    if (!t.toolboxId && t.vanId) await store.update("technicians", t.id, { toolboxId: id(t.vanId) });
  for (const r of await store.list<Doc & { id: string; vanId?: string; toolboxId?: string }>("stockLedger"))
    if (!r.toolboxId && r.vanId) await store.update("stockLedger", r.id, { toolboxId: id(r.vanId) });
}

/** Restore demo data. Field test results are kept. */
export async function resetDemo() {
  const store = await getStore();
  const tests = await store.list<Doc & { id: string }>("fieldTests");
  const data = buildSeed();
  data.fieldTests = Object.fromEntries(tests.map((t) => [t.id, t]));
  await store.replaceAll(data);
}
