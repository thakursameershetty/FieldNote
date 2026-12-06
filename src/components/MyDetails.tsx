"use client";

import { useState } from "react";
import { RadioDot, Sheet } from "@/components/Sheet";
import { haptic } from "@/lib/haptics";
import { LANGUAGES } from "@/lib/languages";
import { cn } from "@/lib/utils";

interface Me {
  id: string;
  name: string;
  phone?: string;
  languages: string[];
}

/**
 * A technician changes their own name, number and the language they hear messages in.
 * Where they work and their toolbox stay with the supervisor.
 */
export function MyDetails({ open, me, onClose, onSaved }: { open: boolean; me: Me | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [lang, setLang] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Untouched fields show what's saved.
  const nameV = name ?? me?.name ?? "";
  const phoneV = phone ?? me?.phone ?? "";
  const langV = lang ?? me?.languages[0] ?? "te";

  const close = () => {
    setName(null);
    setPhone(null);
    setLang(null);
    setError(null);
    onClose();
  };

  const save = async () => {
    if (!me) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/team/${me.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: nameV.trim(),
        phone: phoneV.trim(),
        // Main language first; the others they speak stay.
        languages: [langV, ...me.languages.filter((c) => c !== langV)],
      }),
    });
    const j = await res.json().catch(() => ({ ok: false }));
    setBusy(false);
    if (!j.ok) {
      haptic("error");
      return setError(j.error ?? "Could not save. Try again.");
    }
    haptic("success");
    onSaved();
    close();
  };

  const field = "min-h-12 w-full bg-transparent px-4 outline-none placeholder:text-muted";
  return (
    <Sheet open={open} onClose={close} label="My details" title="My details" subtitle="Your supervisor sees these. Location and toolbox are set by your supervisor.">
      <div className="overflow-hidden rounded-[20px] border border-ink/[0.08] bg-white">
        <input className={cn(field, "text-[16px] font-semibold")} value={nameV} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={40} autoComplete="name" />
        <input
          className={cn(field, "border-t border-ink/[0.06] text-[15px]")}
          value={phoneV}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone"
          aria-label="Phone"
          inputMode="tel"
          maxLength={20}
          autoComplete="tel"
        />
      </div>
      <p className="mt-1 px-1 text-[12px] font-semibold text-muted">I hear messages in</p>
      <div role="radiogroup" aria-label="I hear messages in" className="flex min-h-0 shrink! flex-col overflow-y-auto rounded-[20px] border border-ink/[0.08] bg-white [&>*+*]:border-t [&>*+*]:border-ink/[0.06]">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            role="radio"
            aria-checked={l.code === langV}
            data-haptic="select"
            onClick={() => setLang(l.code)}
            className="flex min-h-13 w-full items-center gap-3 px-4 text-left transition active:bg-mist"
          >
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[15px] font-semibold", l.code === langV && "text-signal")}>{l.name}</span>
              {l.code !== "en" && <span className="block text-[13px] text-muted">{l.native}</span>}
            </span>
            <RadioDot on={l.code === langV} />
          </button>
        ))}
      </div>
      {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
      <button
        type="button"
        disabled={!nameV.trim() || busy || !me}
        onClick={save}
        className="min-h-13 w-full shrink-0 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none"
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </Sheet>
  );
}
