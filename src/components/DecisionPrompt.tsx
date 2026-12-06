"use client";

import { Sheet } from "@/components/Sheet";
import { cn } from "@/lib/utils";
import type { VoiceMessage } from "@/lib/types";
import { inr } from "@/lib/util";

export type PendingDecision = {
  message: VoiceMessage;
  /** Who the request is from and what it's for, e.g. "Ravi · Job #2041 · 1 capacitor, 1 PCB". */
  label?: string;
};

/**
 * After the supervisor talks, FieldNote asks before touching money:
 * "You said 'okay, pampinchu'. Approve ₹7,150?" One tap decides; nothing happens otherwise.
 */
export function DecisionPrompt({
  pending,
  busy,
  onDecide,
  onClose,
}: {
  pending: PendingDecision | null;
  busy?: boolean;
  onDecide: (approvalId: string, decision: "approved" | "rejected") => void;
  onClose: () => void;
}) {
  const s = pending?.message.suggestion;
  const said = pending?.message.transcript || pending?.message.english;
  const approve = s?.intent === "approved";
  return (
    <Sheet
      open={!!s}
      onClose={onClose}
      label="Confirm decision"
      title={s ? (approve ? `Approve ${inr(s.totalInr)}?` : "Reject this request?") : ""}
      subtitle={pending?.label}
    >
      {said && (
        <div className="rounded-2xl bg-mist/70 px-4 py-3 text-[15px] leading-snug">
          <p className="text-[12px] font-semibold text-muted">You said</p>
          <p className="mt-0.5">“{said}”</p>
          {pending?.message.english && pending.message.english !== said && <p className="mt-1 text-[13px] text-muted">{pending.message.english}</p>}
        </div>
      )}
      {s && (
        <div className="mt-1 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide(s.approvalId, "approved")}
            data-haptic="success"
            className={cn(
              "min-h-13 rounded-full py-3.5 font-semibold transition active:scale-[0.98] disabled:opacity-50",
              approve ? "bg-gradient-to-b from-[#4A82FF] to-signal text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)]" : "border border-ink/10 bg-white text-ink",
            )}
          >
            Approve
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide(s.approvalId, "rejected")}
            data-haptic="warning"
            className={cn(
              "min-h-13 rounded-full py-3.5 font-semibold transition active:scale-[0.98] disabled:opacity-50",
              !approve ? "bg-danger text-white" : "border border-ink/10 bg-white text-ink",
            )}
          >
            Reject
          </button>
        </div>
      )}
      <button type="button" onClick={onClose} className="mt-1 min-h-11 text-[14px] font-semibold text-muted">
        Not now, keep it pending
      </button>
    </Sheet>
  );
}
