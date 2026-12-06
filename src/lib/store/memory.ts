import type { Collection, DataStore, Doc, Tx } from "./types";

type Tables = Map<Collection, Map<string, Doc>>;

const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

function matches(doc: Doc, where?: Record<string, unknown>) {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => doc[k] === v);
}

/**
 * In-memory store. Lives on globalThis so dev hot reloads and separate route
 * bundles share one copy. Transactions are serialised and their writes applied
 * together at the end, so a failed transaction changes nothing.
 */
export class MemoryStore implements DataStore {
  readonly kind = "memory" as const;
  private tables: Tables = new Map();
  private lock: Promise<unknown> = Promise.resolve();

  private table(col: Collection) {
    let t = this.tables.get(col);
    if (!t) {
      t = new Map();
      this.tables.set(col, t);
    }
    return t;
  }

  async get<T = Doc>(col: Collection, id: string): Promise<T | null> {
    const d = this.table(col).get(id);
    return d ? (clone(d) as T) : null;
  }

  async list<T = Doc>(col: Collection, where?: Record<string, unknown>): Promise<T[]> {
    return [...this.table(col).values()].filter((d) => matches(d, where)).map((d) => clone(d) as T);
  }

  async set(col: Collection, id: string, data: Doc) {
    this.table(col).set(id, clone({ ...data, id }));
  }

  async update(col: Collection, id: string, patch: Doc) {
    const cur = this.table(col).get(id);
    if (!cur) throw new Error(`${col}/${id} not found`);
    this.table(col).set(id, clone({ ...cur, ...patch }));
  }

  async transaction<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    const run = async () => {
      const writes: (() => void)[] = [];
      const tx: Tx = {
        get: (col, id) => this.get(col, id),
        set: (col, id, data) => writes.push(() => this.table(col).set(id, clone({ ...data, id }))),
        update: (col, id, patch) =>
          writes.push(() => {
            const cur = this.table(col).get(id);
            if (!cur) throw new Error(`${col}/${id} not found`);
            this.table(col).set(id, clone({ ...cur, ...patch }));
          }),
      };
      const result = await fn(tx);
      writes.forEach((w) => w());
      return result;
    };
    const p = this.lock.then(run, run);
    this.lock = p.catch(() => undefined);
    return p;
  }

  async replaceAll(data: Partial<Record<Collection, Record<string, Doc>>>) {
    this.tables = new Map();
    for (const [col, docs] of Object.entries(data) as [Collection, Record<string, Doc>][]) {
      for (const [id, d] of Object.entries(docs)) this.table(col).set(id, clone({ ...d, id }));
    }
  }
}
