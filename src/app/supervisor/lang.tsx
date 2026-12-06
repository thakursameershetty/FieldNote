"use client";

import { useState, useSyncExternalStore } from "react";
import { Sheet } from "@/components/Sheet";
import { langByCode, LANGUAGES } from "@/lib/languages";
import { cn } from "@/lib/utils";
import { pinHeaders, usePin } from "./pin";

/**
 * The supervisor's own language: technicians' voice notes are translated into it and
 * read out in it. One copy for the whole dashboard, loaded once from the server.
 */
let current = "te";
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function subscribe(f: () => void) {
  subs.add(f);
  if (!loaded) {
    loaded = true;
    void fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { supervisorLanguage?: string }) => {
        if (j.supervisorLanguage && j.supervisorLanguage !== current) {
          current = j.supervisorLanguage;
          emit();
        }
      })
      .catch(() => undefined);
  }
  return () => subs.delete(f);
}

export function useSupervisorLang() {
  const pin = usePin();
  const lang = useSyncExternalStore(subscribe, () => current, () => "te");
  const set = (code: string) => {
    current = code;
    emit();
    void fetch("/api/settings", { method: "POST", headers: pinHeaders(pin), body: JSON.stringify({ supervisorLanguage: code }) });
  };
  return [lang, set] as const;
}

/** "Your language: Telugu", opening a picker. Used in the sidebar and the phone menu. */
export function LanguageButton({ className, children }: { className?: string; children?: (name: string, short: string) => React.ReactNode }) {
  const [lang] = useSupervisorLang();
  const [open, setOpen] = useState(false);
  const name = langByCode(lang)?.name ?? lang;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children ? children(name, langByCode(lang)?.short ?? lang) : `Your language: ${name}`}
      </button>
      <LanguageSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function LanguageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [lang, setLang] = useSupervisorLang();
  return (
    <>
      <Sheet open={open} onClose={onClose} label="Your language" title="Your language" subtitle="Technicians' voice notes are translated into it and read out to you">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Your language">
          {LANGUAGES.map((x) => (
            <button
              key={x.code}
              type="button"
              role="radio"
              aria-checked={lang === x.code}
              onClick={() => {
                setLang(x.code);
                onClose();
              }}
              className={cn(
                "flex min-h-14 flex-col items-start justify-center rounded-2xl border px-4 text-left transition",
                lang === x.code ? "border-signal bg-pastel" : "border-ink/10 bg-white",
              )}
            >
              <span className={cn("text-[15px] font-semibold", lang === x.code && "text-signal")}>{x.name}</span>
              {x.code !== "en" && <span className="text-[13px] text-muted">{x.native}</span>}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
