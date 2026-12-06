"use client";

import { useCallback, useEffect, useState } from "react";
import { TARGETS, type TranslateTarget } from "@/lib/translate";

const KEY = "fieldnote:translate";
const cache = new Map<string, string>();
const inflight = new Set<string>();

/** The technician's chosen display language (null = original), kept on this phone. */
export function useTranslatePref() {
  const [target, setTarget] = useState<TranslateTarget | null>(null);
  useEffect(() => {
    const v = localStorage.getItem(KEY);
    // Read after hydration so server and client render the same first frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (v && v in TARGETS) setTarget(v as TranslateTarget);
  }, []);
  const choose = useCallback((t: TranslateTarget | null) => {
    setTarget(t);
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  }, []);
  return [target, choose] as const;
}

/**
 * Display-only translations for a list of lines. Returns a lookup; lines not
 * translated yet return undefined and show in the original until they arrive.
 */
export function useTranslations(target: TranslateTarget | null, texts: string[]) {
  const [, bump] = useState(0);
  const [loading, setLoading] = useState(false);
  // One string that changes whenever the lines do; the effect reads the lines back out of it.
  const sig = target ? texts.join("\u0001") : "";

  useEffect(() => {
    if (!target) return;
    const missing = [...new Set(sig.split("\u0001").filter((t) => t.trim() && !cache.has(`${target}|${t}`) && !inflight.has(`${target}|${t}`)))];
    if (!missing.length) return;
    const timer = setTimeout(async () => {
      missing.forEach((t) => inflight.add(`${target}|${t}`));
      setLoading(true);
      try {
        for (let i = 0; i < missing.length; i += 40) {
          const chunk = missing.slice(i, i + 40);
          const res = await fetch("/api/translate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ target, texts: chunk }),
          });
          const body = (await res.json()) as { ok?: boolean; texts?: string[] };
          if (body.ok && body.texts) chunk.forEach((t, k) => cache.set(`${target}|${t}`, body.texts![k] ?? t));
          bump((n) => n + 1);
        }
      } catch {
        /* show originals */
      } finally {
        missing.forEach((t) => inflight.delete(`${target}|${t}`));
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [target, sig]);

  const lookup = useCallback((text: string) => (target ? cache.get(`${target}|${text}`) : undefined), [target]);
  return { lookup, loading };
}
