"use client";

import { haptic } from "@/lib/haptics";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { applianceIcon } from "@/components/appliance";
import { Icon } from "@/components/Icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { SparklesIcon } from "@/components/icons/sparkles";
import { XIcon } from "@/components/icons/x";
import { HoldToTalk } from "@/components/Walkie";
import { usePoll } from "@/hooks/usePoll";
import type { BillDraft, BillLine } from "@/lib/bill-reader";
import type { combinedView } from "@/lib/toolbox";
import type { ApplianceType } from "@/lib/types";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";
import { useLocations } from "../../location";
import { pinHeaders, usePin } from "../../pin";
import { Page } from "../../ui";

type Combined = Awaited<ReturnType<typeof combinedView>>;
type Upload = { id: string; file: File; url: string | null };
type Line = BillLine & { key: string };
type Dest = { kind: "place"; id: string } | { kind: "new_toolbox"; location: string };

const APPLIANCES: { id: ApplianceType; name: string }[] = [
  { id: "ac", name: "AC" },
  { id: "refrigerator", name: "Fridge" },
  { id: "washing_machine", name: "Washer" },
];

/** Big photos make slow uploads and slow reading: send them at most 2000 px, as JPEG. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size < 900_000) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok) => c.toBlob((b) => ok(b ?? file), "image/jpeg", 0.85));
  } catch {
    return file; // e.g. HEIC the browser can't draw: send as is
  }
}

const field = "min-h-11 w-full rounded-xl border border-ink/10 bg-white px-3 text-[14px] outline-none placeholder:text-muted focus:border-signal";

/**
 * Stock in from a supplier bill: photos or PDFs, a spoken list, or typed. FieldNote reads
 * it into lines, matched to parts we stock or proposed as new ones; the supervisor checks
 * them, picks where it all goes, and adds it in one go.
 */
export default function ReceiveStock() {
  const pin = usePin();
  const router = useRouter();
  const { location, locations } = useLocations();
  const { data } = usePoll<Combined>(`/api/toolbox?team=${encodeURIComponent(location)}`, 15_000, { headers: pinHeaders(pin) });
  const places = data?.toolboxes ?? [];

  const [files, setFiles] = useState<Upload[]>([]);
  const [audio, setAudio] = useState<{ blob: Blob; sec: number } | null>(null);
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<BillDraft | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [bill, setBill] = useState({ supplier: "", billNo: "", date: "" });
  const [dest, setDest] = useState<Dest | null>(null);
  const [saving, setSaving] = useState(false);

  // Free the photo previews.
  useEffect(() => () => files.forEach((f) => f.url && URL.revokeObjectURL(f.url)), [files]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...list].slice(0, 6 - files.length).map((file) => ({ id: `${file.name}-${file.size}-${Math.random()}`, file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null }));
    setFiles([...files, ...next]);
  };

  const read = async () => {
    setReading(true);
    setError(null);
    try {
      const body = new FormData();
      for (const f of files) body.append("files", await shrink(f.file), f.file.name);
      if (audio) body.append("audio", audio.blob, "stock.wav");
      if (text.trim()) body.append("text", text.trim());
      const res = await fetch("/api/stock/read", { method: "POST", headers: { "x-supervisor-pin": pin }, body });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error ?? "Could not read that");
      const d = j.draft as BillDraft;
      if (!d.lines.length) throw new Error("No parts found in that. Try a clearer photo, or say the items.");
      setDraft(d);
      setLines(d.lines.map((l, i) => ({ ...l, key: `${i}-${l.sku || l.name}` })));
      setBill({ supplier: d.supplier, billNo: d.billNo, date: d.date });
      // Where it goes: what they said, else this location's store room.
      const room = places.find((p) => p.kind === "store" && (location === "all" || p.area === location)) ?? places.find((p) => p.kind === "store");
      setDest(d.destination?.kind === "place" ? d.destination : d.destination?.kind === "new_toolbox" ? { kind: "new_toolbox", location: location === "all" ? (locations[0]?.name ?? "") : location } : room ? { kind: "place", id: room.id } : null);
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not read that");
    } finally {
      setReading(false);
    }
  };

  const destName = !dest ? "" : dest.kind === "new_toolbox" ? `a new toolbox at ${dest.location}` : (places.find((p) => p.id === dest.id)?.name ?? "");
  const units = lines.reduce((s, l) => s + l.qty, 0);
  const cost = lines.reduce((s, l) => s + l.qty * l.costInr, 0);
  const fresh = lines.filter((l) => !l.sku).length;
  const bad = lines.some((l) => !l.sku && (l.name.trim().length < 2 || !(l.priceInr > 0)));

  const save = async () => {
    if (!dest) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/stock/receive", {
        method: "POST",
        headers: pinHeaders(pin),
        body: JSON.stringify({
          destination: dest.kind === "new_toolbox" ? { ...dest, people: [] } : dest,
          lines: lines.map((l) =>
            l.sku
              ? { sku: l.sku, qty: l.qty, costInr: l.costInr || undefined }
              : { newPart: { name: l.name.trim(), short: (l.short || l.name).trim().slice(0, 30), priceInr: l.priceInr, appliance: l.appliance, aliases: l.said && l.said.toLowerCase() !== l.name.toLowerCase() ? [l.said.slice(0, 40)] : [] }, qty: l.qty, costInr: l.costInr || undefined },
          ),
          bill: { ...bill, source: files.length ? "photo" : audio ? "voice" : "text" },
        }),
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error ?? "Could not add it");
      haptic("success");
      router.push(`/supervisor/stock?box=${j.toolbox.id}&added=${encodeURIComponent(`${j.units} item${j.units === 1 ? "" : "s"} added to ${j.toolbox.name}${j.newParts ? ` · ${j.newParts} new part${j.newParts === 1 ? "" : "s"}` : ""}`)}`);
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not add it");
      setSaving(false);
    }
  };

  const set = (key: string, patch: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const ready = files.length > 0 || !!audio || text.trim().length > 2;

  return (
    <Page>
      <Link href="/supervisor/stock" className="mb-4 inline-flex min-h-10 items-center gap-1.5 self-start rounded-full px-1 text-[14px] font-semibold text-muted hover:text-ink">
        <Icon icon={ArrowLeftIcon} size={16} /> Stock
      </Link>
      <h1 className="text-[32px] leading-none font-semibold tracking-[-0.045em] md:text-[34px]">Add from a bill</h1>
      <p className="mt-2 text-sm text-muted">Photograph the supplier&apos;s bill, or just say what came in. FieldNote reads every line; you check it before anything is added.</p>

      {!draft ? (
        <section className="mt-6 rounded-[24px] border border-ink/[0.06] bg-white p-5 shadow-[0_18px_40px_-32px_rgba(15,15,23,0.4)]">
          {/* Bills: photos or PDFs. */}
          <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-signal/25 bg-pastel/40 px-4 py-6 text-center transition hover:border-signal/50 hover:bg-pastel/70">
            <input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} disabled={files.length >= 6} />
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-signal shadow-sm">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </span>
            <span className="text-[15px] font-semibold">Photograph or upload bills</span>
            <span className="text-[13px] text-muted">Photos or PDFs · up to 6 · several pages of one bill is fine</span>
          </label>
          {files.length > 0 && (
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {files.map((f) => (
                <li key={f.id} className="relative aspect-[3/4] overflow-hidden rounded-xl border border-ink/10 bg-mist">
                  {f.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.url} alt={f.file.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="grid h-full place-items-center px-2 text-center text-[11px] font-semibold text-muted">PDF · {f.file.name}</span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${f.file.name}`}
                    onClick={() => setFiles(files.filter((x) => x.id !== f.id))}
                    className="absolute top-1 right-1 grid h-7 w-7 place-items-center rounded-full bg-ink/70 text-white"
                  >
                    <Icon icon={XIcon} size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="my-5 flex items-center gap-3 text-[12px] font-semibold text-muted">
            <span className="h-px flex-1 bg-ink/[0.08]" /> and / or <span className="h-px flex-1 bg-ink/[0.08]" />
          </div>

          {/* Or say it. */}
          {audio ? (
            <div className="flex items-center gap-3 rounded-2xl bg-mist/80 px-4 py-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-signal text-[13px] font-bold text-white">✓</span>
              <span className="flex-1 text-[14px] font-semibold">Voice note · {Math.round(audio.sec)} s</span>
              <button type="button" onClick={() => setAudio(null)} className="text-[13px] font-semibold text-muted hover:text-ink">
                Remove
              </button>
            </div>
          ) : (
            <HoldToTalk className="w-full" size="lg" maxSec={120} label="Hold and say what came in" onRecorded={async (blob, sec) => setAudio({ blob, sec })} />
          )}
          <p className="mt-2 px-1 text-[12px] text-muted">e.g. “Sri Sai Traders bill, padi capacitors 35/5 three hundred each, four R32 gas, store room lo pettu.” Any language.</p>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="Or type it: 10 capacitor 35/5 @ 300, 4 R32 gas @ 1250…"
            className="mt-4 w-full resize-y rounded-2xl border border-ink/10 bg-white px-4 py-3 text-[14px] outline-none placeholder:text-muted focus:border-signal"
          />

          {error && <p className="mt-3 px-1 text-[13px] font-medium text-danger">{error}</p>}
          <button
            type="button"
            disabled={!ready || reading}
            onClick={read}
            className="mt-4 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none"
          >
            <Icon icon={SparklesIcon} size={17} play={reading} />
            {reading ? "Reading every line…" : "Read it"}
          </button>
        </section>
      ) : (
        <>
          {/* The bill. */}
          <section className="mt-6 rounded-[24px] border border-ink/[0.06] bg-white p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["supplier", "Supplier"],
                  ["billNo", "Bill no."],
                  ["date", "Date"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="block">
                  <span className="mb-1 block px-1 text-[12px] font-semibold text-muted">{label}</span>
                  <input className={field} value={bill[k]} onChange={(e) => setBill({ ...bill, [k]: e.target.value })} placeholder="Not on the bill" />
                </label>
              ))}
            </div>
            {draft.transcript && <p className="mt-3 rounded-xl bg-mist/70 px-3 py-2 text-[13px] text-ink/75 italic">“{draft.transcript}”</p>}
          </section>

          {/* Where it goes. */}
          <section className="mt-4 rounded-[24px] border border-ink/[0.06] bg-white p-5">
            <h2 className="text-[15px] font-semibold">Goes into</h2>
            <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Goes into">
              {places.map((p) => {
                const on = dest?.kind === "place" && dest.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setDest({ kind: "place", id: p.id })}
                    className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition", on ? "border-signal bg-pastel text-signal" : "border-ink/10 bg-white text-ink/70")}
                  >
                    {p.kind === "store" && <span className="grid h-4.5 w-4.5 place-items-center rounded bg-ink text-[9px] font-bold text-white">S</span>}
                    {p.name}
                    {p.kind !== "store" && p.people.length > 0 && <span className="font-normal opacity-70">· {p.people.map((x) => x.name).join(", ")}</span>}
                  </button>
                );
              })}
              <button
                type="button"
                role="radio"
                aria-checked={dest?.kind === "new_toolbox"}
                onClick={() => setDest({ kind: "new_toolbox", location: location === "all" ? (locations[0]?.name ?? "") : location })}
                className={cn("min-h-10 rounded-full border border-dashed px-3.5 text-[13px] font-semibold transition", dest?.kind === "new_toolbox" ? "border-signal bg-pastel text-signal" : "border-ink/20 text-ink/70")}
              >
                + New toolbox
              </button>
            </div>
            {dest?.kind === "new_toolbox" && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[12px] font-semibold text-muted">At</span>
                {locations.map((l) => (
                  <button
                    key={l.name}
                    type="button"
                    onClick={() => setDest({ kind: "new_toolbox", location: l.name })}
                    className={cn("min-h-9 rounded-full px-3 text-[12px] font-semibold", dest.location === l.name ? "bg-ink text-white" : "bg-mist text-ink/70")}
                  >
                    {l.name}
                  </button>
                ))}
                <span className="ml-1 text-[12px] text-muted">Hand it to someone later from Stock.</span>
              </div>
            )}
          </section>

          {/* The lines. */}
          <section className="mt-4 overflow-hidden rounded-[24px] border border-ink/[0.06] bg-white">
            <div className="flex items-baseline justify-between px-5 pt-4 pb-3">
              <h2 className="text-[15px] font-semibold">
                {lines.length} line{lines.length === 1 ? "" : "s"}
              </h2>
              <p className="text-[12px] text-muted">
                {lines.length - fresh} in your list{fresh ? ` · ${fresh} new` : ""}
              </p>
            </div>
            <ul>
              {lines.map((l) => (
                <li key={l.key} className="border-t border-ink/[0.06] px-5 py-3.5">
                  <div className="flex items-start gap-3">
                    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", l.sku ? "bg-pastel text-signal" : "bg-offline-bg text-offline")}>
                      <Icon icon={applianceIcon(l.appliance)} size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      {l.sku ? (
                        <p className="text-[14px] font-semibold">{l.name}</p>
                      ) : (
                        <input className={cn(field, "min-h-9 font-semibold")} value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} aria-label="New part name" />
                      )}
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
                        <span className={cn("rounded-full px-1.5 py-px text-[11px] font-semibold", l.sku ? "bg-done-bg text-done" : "bg-offline-bg text-offline")}>{l.sku ? "In your list" : "New part"}</span>
                        {l.said && l.said !== l.name && <span className="truncate">Bill says “{l.said}”</span>}
                      </p>
                    </div>
                    <button type="button" aria-label={`Remove ${l.name}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink">
                      <Icon icon={XIcon} size={14} />
                    </button>
                  </div>
                  <div className="mt-2.5 ml-12 flex flex-wrap items-end gap-3">
                    <label className="block w-24">
                      <span className="mb-1 block text-[11px] font-semibold text-muted">Qty</span>
                      <input className={cn(field, "min-h-9 tabular-nums")} inputMode="numeric" value={l.qty} onChange={(e) => set(l.key, { qty: Math.max(1, Math.min(1000, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
                    </label>
                    <label className="block w-28">
                      <span className="mb-1 block text-[11px] font-semibold text-muted">Cost each (₹)</span>
                      <input className={cn(field, "min-h-9 tabular-nums")} inputMode="numeric" value={l.costInr || ""} placeholder="—" onChange={(e) => set(l.key, { costInr: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                    </label>
                    {!l.sku && (
                      <>
                        <label className="block w-28">
                          <span className="mb-1 block text-[11px] font-semibold text-muted">We charge (₹)</span>
                          <input className={cn(field, "min-h-9 tabular-nums", !(l.priceInr > 0) && "border-danger/50")} inputMode="numeric" value={l.priceInr || ""} placeholder="Set" onChange={(e) => set(l.key, { priceInr: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[11px] font-semibold text-muted">For</span>
                          <select className={cn(field, "min-h-9 pr-8")} value={l.appliance} onChange={(e) => set(l.key, { appliance: e.target.value as ApplianceType })}>
                            {APPLIANCES.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    <p className="ml-auto pb-2 text-[14px] font-semibold tabular-nums">{l.costInr ? inr(l.qty * l.costInr) : `${l.qty} ×`}</p>
                  </div>
                </li>
              ))}
            </ul>
            {!lines.length && <p className="border-t border-ink/[0.06] px-5 py-8 text-center text-[14px] text-muted">All lines removed.</p>}
          </section>

          {/* Confirm. */}
          <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 mt-4 rounded-[24px] border border-ink/[0.06] bg-white/90 p-4 shadow-[0_18px_40px_-20px_rgba(15,15,23,0.35)] backdrop-blur-xl md:bottom-6">
            {error && <p className="mb-2 px-1 text-[13px] font-medium text-danger">{error}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 text-[13px] text-muted">
                <span className="text-[15px] font-semibold text-ink tabular-nums">{units} items</span>
                {cost > 0 && <> · {inr(cost)} on the bill</>}
                {bad && <span className="block text-danger">Give each new part a name and what we charge.</span>}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setLines([]);
                }}
                className="min-h-11 rounded-full px-4 text-[14px] font-semibold text-muted hover:text-ink"
              >
                Start over
              </button>
              <button
                type="button"
                disabled={!lines.length || !dest || bad || saving}
                onClick={save}
                className="min-h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-30"
              >
                {saving ? "Adding…" : `Add to ${destName || "…"}`}
              </button>
            </div>
          </div>
        </>
      )}
    </Page>
  );
}
