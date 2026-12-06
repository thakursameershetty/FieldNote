"use client";

import { useState } from "react";
import { usePoll } from "@/hooks/usePoll";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";

export interface BillVersion {
  id: string;
  version: number;
  token: string;
  totalInr: number;
  added: string[];
  replaced: boolean;
  at: string;
}
interface BillInfo {
  bills: BillVersion[];
  parts: { sku: string; name: string; short: string; priceInr: number; inToolbox: number }[];
}

/**
 * More work after the bill went out ("fit the stand too"): pick a part or type the work and
 * its price. It makes the next bill (v2, v3…) with everything on it, and a new link.
 */
export function AddToBill({
  jobId,
  headers,
  by,
  onAdded,
  className,
}: {
  jobId: string;
  headers?: Record<string, string>;
  by?: string;
  onAdded?: (r: { version: number; total_inr: number; invoice_url: string }) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { data } = usePoll<BillInfo>(open ? `/api/jobs/${jobId}/bill` : null, 0);
  const [sku, setSku] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const part = data?.parts.find((p) => p.sku === sku);
  const unit = price ? Number(price) : (part?.priceInr ?? 0);
  const ok = (part || label.trim()) && qty > 0 && (part || Number(price) > 0);

  const reset = () => {
    setSku(null);
    setLabel("");
    setQty(1);
    setPrice("");
    setErr(null);
  };
  const add = async () => {
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/jobs/${jobId}/bill`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ by, items: [{ ...(part ? { sku: part.sku } : { label: label.trim() }), qty, ...(price ? { priceInr: Number(price) } : {}) }] }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error ?? "Couldn't add it");
      onAdded?.(j);
      reset();
      setOpen(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-ink/10 bg-white text-[14px] font-semibold text-ink transition active:scale-[0.98]", className)}
      >
        <span aria-hidden className="text-[18px] leading-none">+</span> Add to bill
      </button>
    );

  return (
    <div className={cn("rounded-[18px] border border-ink/10 bg-white p-3 text-left", className)}>
      <div className="flex items-center justify-between">
        <p className="text-[14px] font-semibold">Add to the bill</p>
        <button type="button" onClick={() => (reset(), setOpen(false))} className="min-h-8 px-2 text-[13px] font-semibold text-muted">
          Cancel
        </button>
      </div>
      <p className="mt-0.5 text-[12px] text-muted">A new bill is made with everything on it. The old one stays in the history.</p>

      <p className="mt-3 text-[12px] font-semibold uppercase tracking-wider text-muted">A part</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {data ? (
          data.parts.map((p) => (
            <button
              key={p.sku}
              type="button"
              onClick={() => {
                setSku(sku === p.sku ? null : p.sku);
                setLabel("");
                setPrice("");
              }}
              className={cn(
                "min-h-9 rounded-full px-3 text-[13px] font-semibold transition",
                sku === p.sku ? "bg-ink text-white" : "bg-mist text-ink hover:bg-ink/10",
              )}
            >
              {p.short} · {inr(p.priceInr)}
              <span className={cn("ml-1 font-normal", sku === p.sku ? "text-white/70" : "text-muted")}>({p.inToolbox} left)</span>
            </button>
          ))
        ) : (
          <span className="text-[13px] text-muted">Loading parts…</span>
        )}
      </div>

      <p className="mt-3 text-[12px] font-semibold uppercase tracking-wider text-muted">Or other work</p>
      <input
        value={label}
        onChange={(e) => {
          setLabel(e.target.value);
          if (e.target.value) setSku(null);
        }}
        placeholder="e.g. AC outdoor stand"
        className="mt-1.5 min-h-11 w-full rounded-xl border border-ink/10 bg-mist/40 px-3 text-[15px] outline-none focus:border-signal"
      />

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-[12px] font-semibold text-muted">
          Qty
          <div className="mt-1 flex items-center gap-1">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid h-11 w-11 place-items-center rounded-xl bg-mist text-[18px] text-ink" aria-label="Less">
              −
            </button>
            <span className="w-8 text-center text-[16px] font-semibold text-ink tabular-nums">{qty}</span>
            <button type="button" onClick={() => setQty((q) => Math.min(20, q + 1))} className="grid h-11 w-11 place-items-center rounded-xl bg-mist text-[18px] text-ink" aria-label="More">
              +
            </button>
          </div>
        </label>
        <label className="text-[12px] font-semibold text-muted">
          Price each (₹)
          <input
            inputMode="numeric"
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder={part ? String(part.priceInr) : "0"}
            className="mt-1 min-h-11 w-full rounded-xl border border-ink/10 bg-mist/40 px-3 text-[16px] font-semibold text-ink outline-none focus:border-signal"
          />
        </label>
      </div>

      {err && <p className="mt-2 text-[13px] text-danger">{err}</p>}
      <button
        type="button"
        disabled={!ok || busy}
        onClick={() => void add()}
        className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-40"
      >
        {busy ? "Making the new bill…" : ok ? `Add ${inr(unit * qty)} and make a new bill` : "Pick a part, or type the work and price"}
      </button>
    </div>
  );
}

/** Every bill this job has had: the latest on top, older ones marked as replaced. */
export function BillHistory({ jobId, refresh }: { jobId: string; refresh?: number }) {
  const { data } = usePoll<BillInfo>(`/api/jobs/${jobId}/bill?r=${refresh ?? 0}`, 5000);
  const bills = data?.bills ?? [];
  if (bills.length < 2) return null;
  return (
    <div className="rounded-[18px] border border-ink/[0.07] bg-white/80 p-3">
      <p className="text-[12px] font-semibold uppercase tracking-wider text-muted">Bill history</p>
      <ul className="mt-1.5 divide-y divide-ink/[0.06]">
        {[...bills].reverse().map((b) => (
          <li key={b.id}>
            <a href={`/i/${b.token}`} target="_blank" rel="noopener" className="flex min-h-12 items-center gap-3 py-2">
              <span className={cn("grid h-8 w-10 place-items-center rounded-lg text-[12px] font-bold", b.replaced ? "bg-mist text-muted" : "bg-done-bg text-done")}>v{b.version}</span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[15px] font-semibold tabular-nums", b.replaced && "text-muted line-through decoration-ink/20")}>{inr(b.totalInr)}</span>
                <span className="block truncate text-[12px] text-muted">
                  {b.replaced ? "Replaced" : "Current bill"}
                  {b.added.length ? ` · added ${b.added.join(", ")}` : " · first bill"}
                </span>
              </span>
              <span className="text-[13px] font-semibold text-signal">Open ›</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
