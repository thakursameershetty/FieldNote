"use client";

import { haptic } from "@/lib/haptics";
import Link from "next/link";
import { useState } from "react";
import { GlassCard, MonoLabel, RoundButton, TopBar } from "@/components/glass";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { AudioLinesIcon } from "@/components/icons/audio-lines";
import { CheckCheckIcon } from "@/components/icons/check-check";
import { CheckIcon } from "@/components/icons/check";
import { IndianRupeeIcon } from "@/components/icons/indian-rupee";
import { MicIcon } from "@/components/icons/mic";
import { ReceiptTextIcon } from "@/components/icons/receipt-text";
import { Icon } from "@/components/Icon";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { Transcript } from "@/components/Transcript";
import { Button } from "@/components/ui";
import { AddToBill, BillHistory } from "@/components/AddToBill";
import { usePoll } from "@/hooks/usePoll";
import type { JobView } from "@/lib/queries";
import { inr, inr2 } from "@/lib/util";

const approvalLabel: Record<string, string> = {
  discount: "Discount",
  warranty: "Warranty",
  over_limit: "Over limit",
  stock_out: "Stock-out",
  review: "Checked by supervisor",
};

export function DoneScreen({ id }: { id: string }) {
  const { data: v, reload } = usePoll<JobView>(`/api/jobs/${id}`, 3000, { cacheKey: `job-${id}` });
  const [showCost, setShowCost] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [billRev, setBillRev] = useState(0);

  if (!v) return <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center text-sm text-muted">Loading…</main>;
  const { job, invoice, approval, cost, toolbox } = v;
  const d = job.draft;
  const ready = job.status === "ready_to_close" || job.status === "closed";
  const voiceSec = Math.round((job.metrics?.audioInSec ?? 0) + (job.metrics?.noteAudioSec ?? 0));

  const send = async () => {
    if (!invoice) return;
    setSending(true);
    setErr(null);
    try {
      const r = await fetch(`/api/jobs/${id}/tools/send_invoice`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invoice_id: invoice.id, channel: "whatsapp" }),
      }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error);
      await reload();
      haptic("success");
      window.location.href = r.whatsapp_url;
    } catch (e) {
      haptic("error");
      setErr(e instanceof Error ? e.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  const top = (
    <TopBar
      left={
        <RoundButton href="/" label="Back to today">
          <Icon icon={ArrowLeftIcon} size={20} />
        </RoundButton>
      }
      center={<h1 className="text-[17px] font-semibold tracking-[-0.02em]">Job #{job.number}</h1>}
      right={
        invoice ? (
          <RoundButton href={`/i/${invoice.publicToken}`} label="View invoice">
            <Icon icon={ReceiptTextIcon} size={20} />
          </RoundButton>
        ) : undefined
      }
    />
  );

  if (!ready && !d) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5">
        {top}
        <GlassCard className="p-6 text-center text-sm text-muted">Job #{job.number} has no close-out yet. Open the job and tell FieldNote what you fixed.</GlassCard>
        <Link
          href={`/job/${id}`}
          className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.7)]"
        >
          <Icon icon={MicIcon} size={18} /> Open job
        </Link>
      </main>
    );
  }

  const parts = d?.parts ?? [];
  const rows: [string, React.ReactNode][] = [
    ["Fault", job.fault ?? d?.fault ?? "—"],
    ["Work", job.workDone ?? d?.workDone ?? "—"],
    ["Parts", parts.length ? parts.map((p) => `${p.qty} × ${p.short}`).join(", ") : "None"],
    [
      "Toolbox",
      parts.length ? (
        <span className="flex flex-col items-end">
          <span>{ready ? `${toolbox?.name ?? "Toolbox"} updated` : "Not yet"}</span>
          <span className="text-xs font-normal text-muted">{parts.map((p) => `${p.short}: ${toolbox?.stock[p.sku] ?? "?"} left`).join(", ")}</span>
        </span>
      ) : (
        "No change"
      ),
    ],
    [
      "Approval",
      approval ? (
        <span className={approval.status === "approved" ? "text-done" : approval.status === "rejected" ? "text-danger" : "text-offline"}>
          {approvalLabel[approval.type]} {approval.status}
          {approval.type === "discount" && d?.discountPct ? ` · ${d.discountPct}%` : ""}
        </span>
      ) : (
        "Not needed"
      ),
    ],
  ];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-[max(env(safe-area-inset-bottom),20px)]">
      {top}

      <div className="mt-6 flex flex-col items-center gap-2 text-center">
        <span
          className={`glass-strong inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
            ready ? "text-done" : "text-signal"
          }`}
        >
          {ready && <Icon icon={CheckIcon} size={14} play />}
          {job.status === "closed" ? "Closed" : ready ? "Ready to close" : "Draft"}
        </span>
        <p className="text-sm text-muted">
          {job.appliance.label} service · {job.area}
        </p>
      </div>

      <GlassCard strong className="mt-5 px-5 py-1">
        <dl className="divide-y divide-ink/[0.06]">
          {rows.map(([k, val]) => (
            <div key={k} className="flex items-start justify-between gap-4 py-3.5 text-[15px]">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-semibold tracking-[-0.01em]">{val}</dd>
            </div>
          ))}
        </dl>
      </GlassCard>

      <div className="mt-6 flex items-end justify-between px-1">
        <span className="pb-2 text-[15px] text-muted">Total</span>
        <span className="tabular text-[48px] font-semibold leading-none tracking-[-0.045em]">{inr(invoice?.totalInr ?? d?.totalInr ?? 0)}</span>
      </div>
      {invoice && (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-muted">
          {invoice.status === "sent" && <Icon icon={CheckCheckIcon} size={16} play className="text-done" />}
          {invoice.status === "sent" ? "Invoice and WhatsApp summary sent" : "Invoice and WhatsApp summary ready"}
        </p>
      )}

      {invoice && invoice.status === "sent" && (
        <div className="mt-4 flex flex-col gap-2">
          <BillHistory jobId={id} refresh={billRev} />
          <AddToBill jobId={id} by={job.technicianId} onAdded={() => (setBillRev((n) => n + 1), reload())} />
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {voiceSec > 0 && (
          <button
            type="button"
            onClick={() => setShowVoice((x) => !x)}
            className="glass inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-signal"
          >
            <Icon icon={AudioLinesIcon} size={18} play={showVoice} /> Built from {voiceSec} sec of voice
          </button>
        )}
        {showVoice && (
          <GlassCard className="p-4">
            <Transcript lines={(job.transcript ?? []).map((l, i) => ({ id: i, role: l.role, text: l.text, final: true }))} />
          </GlassCard>
        )}
        {cost && (
          <button
            type="button"
            onClick={() => setShowCost((x) => !x)}
            className="glass inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-done"
          >
            <Icon icon={IndianRupeeIcon} size={16} play={showCost} /> Processed for {inr2(cost.totalInr)}
          </button>
        )}
        {showCost && cost && (
          <GlassCard className="p-4 text-sm">
            <MonoLabel className="mb-2 text-[10px]">At paid Gemini rates · demo runs on free tier</MonoLabel>
            {(
              [
                ["Audio in", `${Math.round(job.metrics?.audioInSec ?? 0)} s`, cost.audioInInr],
                ["Audio out", `${Math.round(job.metrics?.audioOutSec ?? 0)} s`, cost.audioOutInr],
                [
                  "Text and tool tokens",
                  `${job.metrics?.tokensIn ?? 0} in, ${job.metrics?.tokensOut ?? 0} out${job.metrics?.tokensEstimated ? " (est.)" : ""}`,
                  cost.tokensInr,
                ],
                ...(cost.noteInr ? [["Offline note", `${Math.round(job.metrics?.noteAudioSec ?? 0)} s`, cost.noteInr] as const] : []),
                ["Cloud Run + Firestore", "per job", cost.infraInr],
                ["WhatsApp summary", "click-to-send", cost.messagingInr],
              ] as const
            ).map(([k, u, c]) => (
              <div key={k} className="grid grid-cols-[1fr_auto] gap-2 py-1">
                <span>
                  {k} <span className="text-xs text-muted">· {u}</span>
                </span>
                <span className="tabular">{inr2(c)}</span>
              </div>
            ))}
            <div className="mt-1 grid grid-cols-[1fr_auto] border-t border-ink/[0.06] pt-2 font-semibold">
              <span>Total</span>
              <span className="tabular">{inr2(cost.totalInr)}</span>
            </div>
          </GlassCard>
        )}
      </div>

      {ready && (
        <Link
          href={`/job/${id}`}
          className="mt-4 flex min-h-14 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.7)] transition active:scale-[0.98]"
        >
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
          </svg>
          Back to chat with {v.supervisor?.name && v.supervisor.name !== "Supervisor" ? v.supervisor.name : "supervisor"}
        </Link>
      )}

      <div className="mt-auto flex flex-col items-center gap-1 pt-8">
        {err && <p className="pb-2 text-center text-sm text-danger">{err}</p>}
        {invoice && (
          <Button onClick={send} disabled={sending} className="w-full" variant={invoice.status === "sent" ? "done" : "primary"}>
            <WhatsAppIcon size={22} />
            {invoice.status === "sent" ? "Open WhatsApp summary" : "Send bill on WhatsApp"}
          </Button>
        )}
        {!ready ? (
          <Link href={`/job/${id}`} className="min-h-12 px-4 py-3 text-[15px] font-semibold text-signal">
            Edit details
          </Link>
        ) : (
          <Link href="/" className="min-h-12 px-4 py-3 text-[15px] font-semibold text-signal">
            Back to today&apos;s jobs
          </Link>
        )}
      </div>
    </main>
  );
}
