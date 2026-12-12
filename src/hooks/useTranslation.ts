"use client";

import { useCallback, useEffect, useState } from "react";
import { TARGETS, type TranslateTarget } from "@/lib/translate";

const KEY = "fieldnote:translate";
const cache = new Map<string, string>();
const inflight = new Set<string>();

/**
 * The chat's display language, kept on this phone per technician (a shared phone keeps each
 * person's choice). Until they pick one, it is their profile language (`fallback`).
 * null = the original words. "Original" is remembered as a choice too.
 */
export function useTranslatePref(owner?: string, fallback?: string | null) {
  const key = owner ? `${KEY}:${owner}` : KEY;
  // undefined: nothing chosen yet on this phone, so the profile language applies.
  const [stored, setStored] = useState<TranslateTarget | null | undefined>(undefined);
  useEffect(() => {
    const v = localStorage.getItem(key);
    // Read after hydration so server and client render the same first frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStored(v === "original" ? null : v && v in TARGETS ? (v as TranslateTarget) : undefined);
  }, [key]);
  const target = stored === undefined ? (fallback && fallback !== "en" && fallback in TARGETS ? fallback : null) : stored;
  const choose = useCallback(
    (t: TranslateTarget | null) => {
      setStored(t);
      localStorage.setItem(key, t ?? "original");
    },
    [key],
  );
  return [target, choose] as const;
}

/** Put a known translation in the cache (fixed lines that need no Gemini call). */
export function seedTranslation(target: TranslateTarget, text: string, translated: string) {
  cache.set(`${target}|${text}`, translated);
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
