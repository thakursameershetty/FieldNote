"use client";

import { haptic } from "@/lib/haptics";
import { useState } from "react";
import { applianceIcon } from "@/components/appliance";
import { Icon } from "@/components/Icon";
import { RadioDot, Sheet } from "@/components/Sheet";
import { usePoll } from "@/hooks/usePoll";
import type { ToolboxPart, ToolboxView } from "@/lib/toolbox";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";
import { pinHeaders, usePin } from "../pin";

export interface BoxLite {
  id: string;
  name: string;
  kind?: "toolbox" | "store";
  area: string;
  people: { id: string; name: string }[];
}

const blue =
  "min-h-13 w-full shrink-0 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none";
const field =
  "min-h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 text-[15px] outline-none placeholder:text-muted focus:border-signal";
const label = "mb-1.5 block px-1 text-[13px] font-semibold";

async function post(pin: string, body: unknown) {
  const res = await fetch("/api/toolbox", { method: "POST", headers: pinHeaders(pin), body: JSON.stringify(body) });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error ?? "Could not save");
  return j;
}

function Stepper({ value, max, onChange, name }: { value: number; max?: number; onChange: (n: number) => void; name: string }) {
  const btn = "grid h-9 w-9 place-items-center rounded-full text-[18px] font-semibold transition active:scale-90 disabled:opacity-25";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" aria-label={`One less ${name}`} disabled={value <= 0} onClick={() => onChange(value - 1)} className={cn(btn, "bg-mist text-ink")}>
        −
      </button>
      <span className={cn("w-8 text-center text-[16px] font-semibold tabular-nums", value ? "text-signal" : "text-muted")}>{value}</span>
      <button
        type="button"
        aria-label={`One more ${name}`}
        disabled={max !== undefined && value >= max}
        onClick={() => onChange(value + 1)}
        className={cn(btn, "bg-pastel text-signal")}
      >
        +
      </button>
    </span>
  );
}

/**
 * Put parts into a toolbox: new stock (bought, or from the store room), or moved
 * out of another toolbox (that one goes down by the same amount).
 */
export function AddPartsSheet({ open, onClose, box, boxes, onDone }: { open: boolean; onClose: () => void; box: BoxLite | null; boxes: BoxLite[]; onDone: (msg: string) => void }) {
  const pin = usePin();
  const isStore = box?.kind === "store";
  // A toolbox fills from its location's store room first; a store room takes new stock (or returns).
  const room = boxes.find((b) => b.kind === "store" && b.area === box?.area && b.id !== box?.id);
  const others = [...(room ? [room] : []), ...boxes.filter((b) => b.id !== box?.id && b.id !== room?.id && (isStore ? b.kind !== "store" : true))];
  const fallback = !isStore && room ? room.id : "new";
  const [picked, setFrom] = useState<string | null>(null);
  const from = picked ?? fallback;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What's in the box we're adding to (and in the one we take from, when moving).
  const here = usePoll<ToolboxView>(open && box ? `/api/toolbox?id=${box.id}` : null, 6000, { headers: pinHeaders(pin) });
  const there = usePoll<ToolboxView>(open && from !== "new" ? `/api/toolbox?id=${from}` : null, 6000, { headers: pinHeaders(pin) });
  const parts = here.data && "parts" in here.data ? [...here.data.parts].sort((a, b) => a.qty - b.qty || a.name.localeCompare(b.name)) : [];
  const avail = (sku: string) => (from === "new" ? undefined : there.data && "parts" in there.data ? (there.data.parts.find((p) => p.sku === sku)?.qty ?? 0) : 0);
  const total = Object.values(qty).reduce((s, n) => s + n, 0);
  const value = parts.reduce((s, p) => s + (qty[p.sku] ?? 0) * p.priceInr, 0);
  const source = others.find((b) => b.id === from);

  const close = () => {
    setQty({});
    setFrom(null);
    setError(null);
    onClose();
  };
  const save = async () => {
    if (!box) return;
    setBusy(true);
    setError(null);
    try {
      const items = Object.entries(qty)
        .filter(([, n]) => n > 0)
        .map(([sku, n]) => ({ sku, qty: n }));
      await post(pin, from === "new" ? { action: "restock", toolboxId: box.id, items } : { action: "move", from, to: box.id, items });
      onDone(from === "new" ? `${total} part${total === 1 ? "" : "s"} added to ${box.name}` : `${total} part${total === 1 ? "" : "s"} moved from ${source?.name} into ${box.name}`);
      close();
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      label="Add parts"
      title={isStore ? `Add stock to ${box?.name ?? "the store room"}` : `Fill ${box?.name ?? "toolbox"}`}
      subtitle="Pick where they come from, then how many of each"
    >
      <div className="-mx-1 flex min-h-0 shrink! flex-col gap-3 overflow-y-auto overscroll-contain px-1 pb-1">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="From">
          {[...(room && !isStore ? [room] : []), { id: "new", name: "New stock", kind: undefined }, ...others.filter((b) => b.id !== room?.id || isStore)].map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={from === b.id}
              onClick={() => {
                setFrom(b.id);
                setQty({});
              }}
              className={cn("min-h-10 rounded-full border px-3.5 text-[13px] font-semibold transition", from === b.id ? "border-signal bg-pastel text-signal" : "border-ink/10 bg-white text-ink/70")}
            >
              {b.id === "new" ? "New stock" : b.kind === "store" ? "From store room" : isStore ? `Back from ${b.name}` : `From ${b.name}`}
            </button>
          ))}
        </div>
        <p className="-mt-1 px-1 text-[12px] text-muted">
          {from === "new"
            ? isStore
              ? "Bought. For a whole supplier bill, use Add from a bill."
              : "Bought and put straight into this toolbox."
            : source?.kind === "store"
              ? `${source.name} goes down by the same amount.`
              : `${source?.name} goes down by the same amount (${source?.people.map((p) => p.name).join(", ") || "no one on it"}).`}
        </p>
        <div className="overflow-hidden rounded-2xl border border-ink/[0.06] bg-white">
          {parts.map((p, i) => {
            const max = avail(p.sku);
            return (
              <div key={p.sku} className={cn("flex items-center gap-3 px-3.5 py-2.5", i > 0 && "border-t border-ink/[0.06]")}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-pastel text-signal">
                  <Icon icon={applianceIcon(p.appliance)} size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{p.name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    Has {p.qty}
                    {qty[p.sku] ? <span className="font-semibold text-signal"> → {p.qty + qty[p.sku]}</span> : null}
                    {max !== undefined && ` · ${max} in ${source?.name}`}
                  </span>
                </span>
                <Stepper name={p.name} value={qty[p.sku] ?? 0} max={max} onChange={(n) => setQty({ ...qty, [p.sku]: n })} />
              </div>
            );
          })}
          {!parts.length && <p className="p-5 text-center text-[13px] text-muted">Loading parts…</p>}
        </div>
      </div>
      {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
      <button type="button" disabled={!total || busy} onClick={save} className={blue}>
        {busy ? "Saving…" : total ? `${from === "new" ? "Add" : "Move"} ${total} part${total === 1 ? "" : "s"} · ${inr(value)}` : "Pick some parts"}
      </button>
    </Sheet>
  );
}

const APPLIANCES = [
  { id: "ac", name: "AC" },
  { id: "refrigerator", name: "Fridge" },
  { id: "washing_machine", name: "Washer" },
] as const;

/** A part that isn't in the catalogue yet. Technicians can say it on the next bill. */
export function NewPartSheet({ open, onClose, boxes, onDone }: { open: boolean; onClose: () => void; boxes: BoxLite[]; onDone: (msg: string) => void }) {
  const pin = usePin();
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  const [price, setPrice] = useState("");
  const [appliance, setAppliance] = useState<(typeof APPLIANCES)[number]["id"]>("ac");
  const [aliases, setAliases] = useState("");
  const [stock, setStock] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setName("");
    setShort("");
    setPrice("");
    setAliases("");
    setStock({});
    setError(null);
    onClose();
  };
  const priceInr = Number(price.replace(/[^\d.]/g, ""));
  const ready = name.trim().length >= 2 && priceInr > 0;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await post(pin, {
        action: "new_part",
        name: name.trim(),
        short: (short.trim() || name.trim()).slice(0, 30),
        priceInr,
        appliance,
        aliases: aliases.split(/[,\n]/),
        stock,
      });
      onDone(`${name.trim()} added to the parts list`);
      close();
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={close} label="New part" title="New part" subtitle="It joins every toolbox's list. Technicians can say it on their next bill.">
      <div className="-mx-1 flex min-h-0 shrink! flex-col gap-4 overflow-y-auto overscroll-contain px-1 pb-1">
        <div>
          <label className={label} htmlFor="np-name">
            Name
          </label>
          <input id="np-name" className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. AC fan capacitor 2.5 µF" maxLength={60} autoComplete="off" />
        </div>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <div>
            <label className={label} htmlFor="np-short">
              What they call it
            </label>
            <input id="np-short" className={field} value={short} onChange={(e) => setShort(e.target.value)} placeholder="fan capacitor" maxLength={30} autoComplete="off" />
          </div>
          <div>
            <label className={label} htmlFor="np-price">
              Price (₹)
            </label>
            <input id="np-price" className={field} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="350" inputMode="numeric" autoComplete="off" />
          </div>
        </div>
        <div>
          <span className={label}>For</span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Appliance">
            {APPLIANCES.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={appliance === a.id}
                onClick={() => setAppliance(a.id)}
                className={cn("flex min-h-12 items-center justify-center gap-2 rounded-2xl border text-[13px] font-semibold transition", appliance === a.id ? "border-signal bg-pastel text-signal" : "border-ink/10 bg-white text-ink/70")}
              >
                <Icon icon={applianceIcon(a.id)} size={16} />
                {a.name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={label} htmlFor="np-alias">
            Other names <span className="font-normal text-muted">(optional, comma between)</span>
          </label>
          <input id="np-alias" className={field} value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="small capacitor, fan condenser" autoComplete="off" />
          <p className="mt-1.5 px-1 text-[12px] text-muted">Any words technicians might say for it, in any language. FieldNote matches them on the bill.</p>
        </div>
        {boxes.length > 0 && (
          <div>
            <span className={label}>
              Starting stock <span className="font-normal text-muted">(optional)</span>
            </span>
            <div className="overflow-hidden rounded-2xl border border-ink/[0.06] bg-white">
              {boxes.map((b, i) => (
                <div key={b.id} className={cn("flex items-center gap-3 px-3.5 py-2.5", i > 0 && "border-t border-ink/[0.06]")}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold">{b.name}</span>
                    <span className="block truncate text-[12px] text-muted">{b.people.map((p) => p.name).join(", ") || "No one on it"}</span>
                  </span>
                  <Stepper name={`in ${b.name}`} value={stock[b.id] ?? 0} onChange={(n) => setStock({ ...stock, [b.id]: n })} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
      <button type="button" disabled={!ready || busy} onClick={save} className={blue}>
        {busy ? "Adding…" : ready ? `Add ${name.trim()} · ${inr(priceInr)}` : "Name and price first"}
      </button>
    </Sheet>
  );
}

/** A new toolbox at a location: empty or a starter kit, and who carries it. */
export function NewToolboxSheet({
  open,
  onClose,
  locations,
  defaultLocation,
  technicians,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  locations: string[];
  defaultLocation?: string;
  technicians: { id: string; name: string; team?: string; toolbox?: string | null }[];
  onDone: (msg: string, id: string) => void;
}) {
  const pin = usePin();
  const [place, setPlace] = useState("");
  const [starter, setStarter] = useState(true);
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const location = place || defaultLocation || locations[0] || "";
  const here = technicians.filter((t) => !location || t.team === location);
  const close = () => {
    setPlace("");
    setStarter(true);
    setPeople([]);
    setError(null);
    onClose();
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const j = await post(pin, { action: "new_toolbox", location, starter, people });
      onDone(`${j.toolbox.name} set up at ${location}`, j.toolbox.id);
      close();
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={close} label="New toolbox" title="New toolbox" subtitle="Set one up, fill it, and hand it to someone">
      <div className="-mx-1 flex min-h-0 shrink! flex-col gap-4 overflow-y-auto overscroll-contain px-1 pb-1">
        <div>
          <span className={label}>Location</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Location">
            {locations.map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={location === l}
                onClick={() => {
                  setPlace(l);
                  setPeople([]);
                }}
                className={cn("min-h-10 rounded-full border px-3.5 text-[13px] font-semibold transition", location === l ? "border-signal bg-pastel text-signal" : "border-ink/10 bg-white text-ink/70")}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className={label}>Fill it with</span>
          <div className="overflow-hidden rounded-2xl border border-ink/[0.06] bg-white">
            {[
              { on: true, title: "Starter kit from the store room", sub: "Two of every part, one of the expensive ones, as far as the store room has them" },
              { on: false, title: "Nothing yet", sub: "Add parts after, from new stock or another toolbox" },
            ].map((o, i) => (
              <button
                key={o.title}
                type="button"
                role="radio"
                aria-checked={starter === o.on}
                onClick={() => setStarter(o.on)}
                className={cn("flex w-full items-center gap-3 px-4 py-3 text-left", i > 0 && "border-t border-ink/[0.06]")}
              >
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[14px] font-semibold", starter === o.on && "text-signal")}>{o.title}</span>
                  <span className="block text-[12px] text-muted">{o.sub}</span>
                </span>
                <RadioDot on={starter === o.on} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className={label}>
            Who carries it <span className="font-normal text-muted">(optional)</span>
          </span>
          <div className="overflow-hidden rounded-2xl border border-ink/[0.06] bg-white">
            {here.map((t, i) => {
              const on = people.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => setPeople(on ? people.filter((x) => x !== t.id) : [...people, t.id])}
                  className={cn("flex w-full items-center gap-3 px-4 py-3 text-left", i > 0 && "border-t border-ink/[0.06]")}
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[14px] font-semibold", on && "text-signal")}>{t.name}</span>
                    <span className="block text-[12px] text-muted">{on ? `Leaves ${t.toolbox ?? "their toolbox"}` : `Has ${t.toolbox ?? "no toolbox"}`}</span>
                  </span>
                  <span className={cn("grid h-6 w-6 place-items-center rounded-md border-2 text-[13px] font-bold", on ? "border-signal bg-signal text-white" : "border-ink/20")}>{on ? "✓" : ""}</span>
                </button>
              );
            })}
            {!here.length && <p className="p-4 text-center text-[13px] text-muted">No one at {location} yet.</p>}
          </div>
        </div>
      </div>
      {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
      <button type="button" disabled={!location || busy} onClick={save} className={blue}>
        {busy ? "Setting up…" : `Set up a toolbox at ${location || "…"}`}
      </button>
    </Sheet>
  );
}

/** Change what a part costs. Bills already sent keep the old price. */
export function PriceSheet({ part, onClose, onDone }: { part: ToolboxPart | null; onClose: () => void; onDone: (msg: string) => void }) {
  const pin = usePin();
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setPrice("");
    setError(null);
    onClose();
  };
  const n = Number(price.replace(/[^\d.]/g, ""));
  const save = async () => {
    if (!part) return;
    setBusy(true);
    setError(null);
    try {
      await post(pin, { action: "set_price", sku: part.sku, priceInr: n });
      onDone(`${part.name} now ${inr(n)}`);
      close();
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={!!part} onClose={close} label="Part price" title={part?.name ?? "Part"} subtitle={part ? `${inr(part.priceInr)} each now. New bills use the new price; bills already sent keep theirs.` : undefined}>
      <div>
        <label className={label} htmlFor="pp-price">
          New price (₹)
        </label>
        <input id="pp-price" className={field} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={part ? String(part.priceInr) : ""} inputMode="numeric" autoComplete="off" autoFocus />
      </div>
      {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
      <button type="button" disabled={!(n > 0) || n === part?.priceInr || busy} onClick={save} className={blue}>
        {busy ? "Saving…" : n > 0 ? `Set to ${inr(n)}` : "Type a price"}
      </button>
    </Sheet>
  );
}
