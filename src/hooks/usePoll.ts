"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cacheGet, cachePut } from "@/lib/offline/db";

/**
 * Fetch JSON now and every `ms`. With `cacheKey`, the last good answer is kept in
 * IndexedDB and shown (marked stale) when the network is down.
 */
export function usePoll<T>(url: string | null, ms = 2000, opts: { cacheKey?: string; headers?: Record<string, string> } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  const load = useCallback(async () => {
    if (!url) return;
    try {
      const r = await fetch(url, { cache: "no-store", headers: optsRef.current.headers });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setData(j);
      setError(null);
      setStale(false);
      if (optsRef.current.cacheKey) void cachePut(optsRef.current.cacheKey, j);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (optsRef.current.cacheKey) {
        const cached = await cacheGet<T>(optsRef.current.cacheKey);
        if (cached) {
          setData((d) => d ?? cached);
          setStale(true);
        }
      }
    }
  }, [url]);

  useEffect(() => {
     
    void load();
    if (!ms) return;
    const t = setInterval(load, ms);
    return () => clearInterval(t);
  }, [load, ms]);

  return { data, error, stale, reload: load };
}
