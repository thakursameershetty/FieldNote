"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { ChevronRightIcon } from "@/components/icons/chevron-right";
import { CloudSyncIcon } from "@/components/icons/cloud-sync";
import { MicIcon } from "@/components/icons/mic";
import { ReceiptTextIcon } from "@/components/icons/receipt-text";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { SendIcon } from "@/components/icons/send";
import { StampIcon } from "@/components/icons/stamp";
import { WifiOffIcon } from "@/components/icons/wifi-off";
import { XIcon } from "@/components/icons/x";
import { Icon } from "@/components/Icon";
import { db, type OutboxItem, type VoiceNote } from "@/lib/offline/db";
import { useConnectivity } from "@/lib/offline/connectivity";
import { retryItem, runSync } from "@/lib/offline/sync";
import { cn } from "@/lib/utils";

export function useQueue() {
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const load = useCallback(async () => {
    setNotes(await db.voiceNotes.orderBy("recordedAt").reverse().toArray());
    setOutbox(await db.outbox.orderBy("createdAt").reverse().toArray());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const on = () => void load();
    window.addEventListener("fieldnote:queue", on);
    const t = setInterval(load, 3000);
    return () => {
      window.removeEventListener("fieldnote:queue", on);
      clearInterval(t);
    };
  }, [load]);
  const waiting =
    notes.filter((n) => n.status === "queued" || n.status === "uploading" || n.status === "failed").length +
    outbox.filter((o) => o.status === "pending" || (o.status === "failed" && o.attempts < 5)).length;
  return { notes, outbox, waiting, reload: load };
}

type Tone = "wait" | "sync" | "ready" | "done" | "bad";

/** Status chip colours, light and dark. */
const CHIP: Record<Tone, [string, string]> = {
  wait: ["bg-offline-bg text-offline", "bg-amber-400/15 text-amber-300"],
  sync: ["bg-pastel text-signal", "bg-[#3370F7]/20 text-[#8AB4FF]"],
  ready: ["bg-pastel-2 text-signal", "bg-[#3370F7]/20 text-[#8AB4FF]"],
  done: ["bg-done-bg text-done", "bg-[#21A861]/[0.16] text-[#5BE49B]"],
  bad: ["bg-danger-bg text-danger", "bg-red-500/15 text-red-300"],
};

const noteStatus = (n: VoiceNote): [string, Tone] => {
  if (n.status === "failed" && n.attempts >= 5) return ["Needs review", "bad"];
  return (
    {
      queued: ["Waiting for signal", "wait"],
      uploading: ["Syncing", "sync"],
      drafted: ["Draft ready", "ready"],
      committed: ["Synced", "done"],
      failed: ["Retrying", "wait"],
    } as const
  )[n.status] as [string, Tone];
};

const outboxStatus = (o: OutboxItem): [string, Tone] =>
  o.status === "done" ? ["Synced", "done"] : o.status === "failed" && o.attempts >= 5 ? ["Needs review", "bad"] : ["Waiting for signal", "wait"];

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function OfflineBanner({ onOpen, dark }: { onOpen: () => void; dark?: boolean }) {
  const conn = useConnectivity();
  const { waiting } = useQueue();
  if (conn.online && !waiting) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex min-h-11 w-full items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-3 text-left text-[13px] font-semibold transition active:scale-[0.99]",
        dark ? "border border-amber-400/20 bg-amber-400/10 text-amber-200" : "glass-strong text-offline",
      )}
    >
      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full", dark ? "bg-amber-400/15" : "bg-offline-bg")}>
        <Icon icon={conn.online ? CloudSyncIcon : WifiOffIcon} size={16} play={conn.online} />
      </span>
      <span className="min-w-0 flex-1 truncate">
        {conn.online ? "Back online · syncing" : `Offline · ${conn.reason || "no signal"}`}
        {waiting ? <span className="font-medium opacity-70">{` · ${waiting} waiting`}</span> : null}
      </span>
      <Icon icon={ChevronRightIcon} size={16} className="opacity-70" />
    </button>
  );
}

export function QueueSheet({ open, onClose, dark }: { open: boolean; onClose: () => void; dark?: boolean }) {
  useScrollLock(open);
  const { notes, outbox, waiting } = useQueue();
  const conn = useConnectivity();
  const [syncing, setSyncing] = useState(false);
  const empty = !notes.length && !outbox.length;

  const sync = async () => {
    setSyncing(true);
    try {
      await runSync();
    } finally {
      setSyncing(false);
    }
  };

  const row = cn("flex items-center gap-3 rounded-2xl px-3 py-3", dark ? "bg-white/[0.06]" : "bg-mist/70");
  const tile = cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", dark ? "bg-white/[0.08] text-white/70" : "bg-white text-muted shadow-[0_1px_2px_rgba(0,0,0,0.06)]");
  const sub = dark ? "text-white/50" : "text-muted";
  const chip = (label: string, tone: Tone) => (
    <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold", CHIP[tone][dark ? 1 : 0])}>{label}</span>
  );
  const retry = (onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-label="Retry"
      className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full transition active:scale-95", dark ? "bg-white/[0.08] text-[#8AB4FF]" : "bg-white text-signal")}
    >
      <Icon icon={RefreshCWIcon} size={15} />
    </button>
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="queue"
          className={cn("fixed inset-0 z-50 flex items-end", dark ? "bg-black/55" : "bg-ink/25")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Queue"
            className={cn(
              "mx-auto flex max-h-[82dvh] w-full max-w-md flex-col rounded-t-[28px] pb-[max(env(safe-area-inset-bottom),20px)] shadow-2xl",
              dark ? "bg-[#17171F] text-white" : "bg-white text-ink",
            )}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn("mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full", dark ? "bg-white/15" : "bg-ink/10")} />
            <header className="flex items-center gap-3 px-5 pb-3 pt-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-[19px] font-semibold tracking-[-0.02em]">Queue</h2>
                <p className={cn("text-[13px]", sub)}>
                  {waiting ? `${waiting} waiting` : "All synced"} · {conn.online ? "online" : "no signal"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void sync()}
                disabled={!conn.online || syncing || empty}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition active:scale-95 disabled:opacity-40",
                  dark ? "bg-white/[0.1] text-white" : "bg-pastel text-signal",
                )}
              >
                <Icon icon={CloudSyncIcon} size={15} play={syncing} /> Sync now
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className={cn("grid h-9 w-9 place-items-center rounded-full transition active:scale-95", dark ? "bg-white/[0.1]" : "bg-mist")}
              >
                <Icon icon={XIcon} size={16} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-4">
              {empty ? (
                <div className="flex flex-col items-center gap-2 px-6 pb-6 pt-8 text-center">
                  <span className={tile}>
                    <Icon icon={CloudSyncIcon} size={18} />
                  </span>
                  <p className="text-[15px] font-semibold">Nothing waiting</p>
                  <p className={cn("text-[13px]", sub)}>Voice notes and bills saved without signal show up here and sync on their own.</p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2 pb-2">
                  {notes.map((n) => {
                    const [label, tone] = noteStatus(n);
                    return (
                      <li key={n.id} className={row}>
                        <span className={tile}>
                          <Icon icon={MicIcon} size={18} play={n.status === "uploading"} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-semibold">Voice note · Job #{n.jobId}</p>
                          <p className={cn("truncate text-[12px]", sub)}>
                            {Math.round(n.durationSec)} s · {time(n.recordedAt)}
                            {n.lastError ? ` · ${n.lastError}` : ""}
                          </p>
                        </div>
                        {chip(label, tone)}
                        {n.status === "failed" && retry(() => void retryItem("note", n.id))}
                      </li>
                    );
                  })}
                  {outbox.map((o) => {
                    const [label, tone] = outboxStatus(o);
                    return (
                      <li key={o.idempotencyKey} className={row}>
                        <span className={tile}>
                          <Icon icon={o.type === "commit" ? ReceiptTextIcon : o.type === "approval" ? StampIcon : SendIcon} size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-semibold">
                            {o.type === "commit" ? "Close-out" : o.type === "approval" ? "Approval request" : "Send bill"} · Job #{o.jobId}
                          </p>
                          <p className={cn("truncate text-[12px]", sub)}>{o.lastError ?? time(o.createdAt)}</p>
                        </div>
                        {chip(label, tone)}
                        {o.status === "failed" && retry(() => void retryItem("outbox", o.idempotencyKey))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
