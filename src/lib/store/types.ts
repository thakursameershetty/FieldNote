export type Collection =
  | "technicians"
  | "toolboxes"
  | "catalogue"
  | "customers"
  | "jobs"
  | "invoices"
  | "approvals"
  | "stockLedger"
  | "events"
  | "ops"
  | "fieldTests"
  | "messages"
  | "messageAudio"
  | "messageMedia"
  | "snapshots"
  | "purchases"
  | "settings";

export type Doc = Record<string, unknown>;

/** Reads must all happen before writes inside a transaction (Firestore rule). */
export interface Tx {
  get<T = Doc>(col: Collection, id: string): Promise<T | null>;
  set(col: Collection, id: string, data: Doc): void;
  update(col: Collection, id: string, patch: Doc): void;
}

export interface DataStore {
  readonly kind: "memory" | "firestore";
  get<T = Doc>(col: Collection, id: string): Promise<T | null>;
  list<T = Doc>(col: Collection, where?: Record<string, unknown>): Promise<T[]>;
  set(col: Collection, id: string, data: Doc): Promise<void>;
  update(col: Collection, id: string, patch: Doc): Promise<void>;
  transaction<R>(fn: (tx: Tx) => Promise<R>): Promise<R>;
  /** Replace everything with the given documents. */
  replaceAll(data: Partial<Record<Collection, Record<string, Doc>>>): Promise<void>;
}
