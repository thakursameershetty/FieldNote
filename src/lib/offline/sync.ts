"use client";

import { db, type OutboxItem, type VoiceNote } from "./db";
import { isOnline } from "./connectivity";

const MAX_ATTEMPTS = 5;
const backoff = (attempts: number) => Math.min(60_000, 2000 * 2 ** Math.max(0, attempts - 1));

let running = false;

/** Process queued voice notes and replay the outbox, exactly once per key. */
export async function runSync() {
  if (running || !isOnline()) return;
  running = true;
  try {
    const now = Date.now();
    const notes = await db.voiceNotes.where("status").anyOf("queued", "uploading", "failed").toArray();
    for (const n of notes) {
      if (n.attempts >= MAX_ATTEMPTS || n.nextAttemptAt > now) continue;
      if (!isOnline()) break;
      await processNote(n);
    }
    const items = await db.outbox.where("status").anyOf("pending", "failed").toArray();
    for (const it of items) {
      if (it.attempts >= MAX_ATTEMPTS || it.nextAttemptAt > now) continue;
      if (!isOnline()) break;
      await replay(it);
    }
  } finally {
    running = false;
    window.dispatchEvent(new Event("fieldnote:queue"));
  }
}

async function processNote(n: VoiceNote) {
  await db.voiceNotes.update(n.id, { status: "uploading" });
  window.dispatchEvent(new Event("fieldnote:queue"));
  try {
    const form = new FormData();
    form.set("jobId", n.jobId);
    form.set("idempotencyKey", n.id);
    form.set("durationSec", String(n.durationSec));
    form.set("audio", n.blob, `note-${n.id}.wav`);
    const res = await fetch("/api/process-note", { method: "POST", body: form });
    const r = await res.json();
    if (!res.ok || !r.ok) throw new Error(r.error ?? `HTTP ${res.status}`);
    await db.voiceNotes.update(n.id, {
      status: "drafted",
      transcript: r.transcript,
      proposal: r.proposal,
      lastError: r.proposal?.ok ? undefined : r.proposal?.say_next,
    });
    if (!r.replayed) {
      await fetch(`/api/jobs/${n.jobId}/metrics`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          noteAudioSec: r.usage.noteAudioSec,
          noteTokensIn: r.usage.noteTokensIn,
          noteTokensOut: r.usage.noteTokensOut,
          tokensEstimated: !!r.usage.estimated,
        }),
      }).catch(() => undefined);
    }
  } catch (e) {
    const attempts = n.attempts + 1;
    await db.voiceNotes.update(n.id, {
      status: "failed",
      attempts,
      nextAttemptAt: Date.now() + backoff(attempts),
      lastError: e instanceof Error ? e.message : String(e),
    });
  }
}

const endpoint: Record<OutboxItem["type"], string> = {
  commit: "commit_close_out",
  approval: "request_approval",
  sendInvoice: "send_invoice",
};

async function replay(it: OutboxItem) {
  try {
    const res = await fetch(`/api/jobs/${it.jobId}/tools/${endpoint[it.type]}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...it.payload, idempotency_key: it.idempotencyKey }),
    });
    const r = await res.json();
    if (!res.ok || !r.ok) {
      // A 4xx is a real answer (e.g. needs approval): stop retrying, show it.
      if (res.status >= 400 && res.status < 500) {
        await db.outbox.update(it.idempotencyKey, { status: "failed", attempts: MAX_ATTEMPTS, lastError: r.error });
        return r;
      }
      throw new Error(r.error ?? `HTTP ${res.status}`);
    }
    await db.outbox.update(it.idempotencyKey, { status: "done" });
    if (it.noteId) await db.voiceNotes.update(it.noteId, { status: "committed" });
    return r;
  } catch (e) {
    const attempts = it.attempts + 1;
    await db.outbox.update(it.idempotencyKey, {
      status: "failed",
      attempts,
      nextAttemptAt: Date.now() + backoff(attempts),
      lastError: e instanceof Error ? e.message : String(e),
    });
    return null;
  }
}

/** Queue a write and try it now. Returns the server result if it went through. */
export async function enqueue(item: Omit<OutboxItem, "createdAt" | "attempts" | "nextAttemptAt" | "status">) {
  const existing = await db.outbox.get(item.idempotencyKey);
  if (existing?.status === "done") return { ok: true, replayed: true };
  const row: OutboxItem = { ...item, createdAt: new Date().toISOString(), attempts: 0, nextAttemptAt: 0, status: "pending" };
  await db.outbox.put(row);
  window.dispatchEvent(new Event("fieldnote:queue"));
  if (!isOnline()) return null;
  const r = await replay(row);
  window.dispatchEvent(new Event("fieldnote:queue"));
  return r;
}

export async function retryItem(kind: "note" | "outbox", id: string) {
  if (kind === "note") await db.voiceNotes.update(id, { attempts: 0, nextAttemptAt: 0, status: "queued" });
  else await db.outbox.update(id, { attempts: 0, nextAttemptAt: 0, status: "pending" });
  await runSync();
}

let workerStarted = false;
export function startSyncWorker() {
  if (workerStarted) return;
  workerStarted = true;
  window.addEventListener("fieldnote:online", () => void runSync());
  setInterval(async () => {
    const pending =
      (await db.voiceNotes.where("status").anyOf("queued", "failed").count()) +
      (await db.outbox.where("status").anyOf("pending", "failed").count());
    if (pending) void runSync();
  }, 15_000);
  void runSync();
}
