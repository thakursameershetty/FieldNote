import { getApps, initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import type { Collection, DataStore, Doc, Tx } from "./types";

function db(): Firestore {
  if (!getApps().length) {
    initializeApp({
      credential: applicationDefault(),
      projectId: process.env.GOOGLE_CLOUD_PROJECT,
    });
  }
  const f = getFirestore();
  try {
    f.settings({ ignoreUndefinedProperties: true });
  } catch {
    // settings() can only be called once per instance
  }
  return f;
}

/** Firestore removes undefined values badly; strip them before writing. */
function clean(d: Doc): Doc {
  return JSON.parse(JSON.stringify(d));
}

export class FirestoreStore implements DataStore {
  readonly kind = "firestore" as const;

  async get<T = Doc>(col: Collection, id: string): Promise<T | null> {
    const s = await db().collection(col).doc(id).get();
    return s.exists ? ({ ...s.data(), id: s.id } as T) : null;
  }

  async list<T = Doc>(col: Collection, where?: Record<string, unknown>): Promise<T[]> {
    let q: FirebaseFirestore.Query = db().collection(col);
    for (const [k, v] of Object.entries(where ?? {})) q = q.where(k, "==", v);
    const s = await q.get();
    return s.docs.map((d) => ({ ...d.data(), id: d.id }) as T);
  }

  async set(col: Collection, id: string, data: Doc) {
    await db().collection(col).doc(id).set(clean({ ...data, id }));
  }

  async update(col: Collection, id: string, patch: Doc) {
    await db().collection(col).doc(id).update(clean(patch));
  }

  async transaction<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    const f = db();
    return f.runTransaction(async (t) => {
      const tx: Tx = {
        get: async <T>(col: Collection, id: string) => {
          const s = await t.get(f.collection(col).doc(id));
          return s.exists ? ({ ...s.data(), id: s.id } as T) : null;
        },
        set: (col, id, data) => void t.set(f.collection(col).doc(id), clean({ ...data, id })),
        update: (col, id, patch) => void t.update(f.collection(col).doc(id), clean(patch)),
      };
      return fn(tx);
    });
  }

  async replaceAll(data: Partial<Record<Collection, Record<string, Doc>>>) {
    const f = db();
    const all: Collection[] = [
      "technicians", "toolboxes", "catalogue", "customers", "jobs", "invoices",
      "approvals", "stockLedger", "events", "ops", "fieldTests", "settings", "messages", "messageAudio", "messageMedia", "snapshots", "purchases",
    ];
    // Field test runs are real results: keep them across demo resets.
    for (const col of all.filter((c) => c !== "fieldTests")) {
      const snap = await f.collection(col).get();
      for (let i = 0; i < snap.docs.length; i += 400) {
        const b = f.batch();
        snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
        await b.commit();
      }
    }
    for (const [col, docs] of Object.entries(data)) {
      const entries = Object.entries(docs ?? {});
      for (let i = 0; i < entries.length; i += 400) {
        const b = f.batch();
        entries.slice(i, i + 400).forEach(([id, d]) => b.set(f.collection(col).doc(id), clean({ ...d, id })));
        await b.commit();
      }
    }
  }
}
