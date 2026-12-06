"use client";

import Dexie, { type EntityTable } from "dexie";

export type NoteStatus = "queued" | "uploading" | "drafted" | "committed" | "failed";

export interface VoiceNote {
  id: string;
  jobId: string;
  blob: Blob;
  mime: string;
  durationSec: number;
  recordedAt: string;
  status: NoteStatus;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  transcript?: string;
  proposal?: {
    ok: boolean;
    draft_id?: string;
    readback?: string;
    total_inr?: number;
    needs_approval?: boolean;
    approval_reason?: string | null;
    approval_type?: string | null;
    say_next?: string;
  };
}

export interface OutboxItem {
  idempotencyKey: string;
  type: "commit" | "approval" | "sendInvoice";
  jobId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  nextAttemptAt: number;
  status: "pending" | "done" | "failed";
  lastError?: string;
  noteId?: string;
}

export interface CacheRow {
  key: string;
  value: unknown;
  at: string;
}

export const db = new Dexie("fieldnote") as Dexie & {
  voiceNotes: EntityTable<VoiceNote, "id">;
  outbox: EntityTable<OutboxItem, "idempotencyKey">;
  cache: EntityTable<CacheRow, "key">;
};

db.version(1).stores({
  voiceNotes: "id, jobId, status, recordedAt",
  outbox: "idempotencyKey, jobId, status, createdAt",
  cache: "key",
});

export async function cachePut(key: string, value: unknown) {
  await db.cache.put({ key, value, at: new Date().toISOString() });
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const row = await db.cache.get(key);
  return (row?.value as T) ?? null;
}
