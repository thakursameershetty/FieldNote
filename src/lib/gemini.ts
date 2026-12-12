import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";
import { check, pause, record, UsageLimitError } from "./usage";

/**
 * generateContent that never hangs: each model gets a short timeout, and a
 * quota error (429) or timeout moves on to the next model in the list. Free-tier
 * keys run out of flash requests quickly; flash-lite usually still has room.
 *
 * Every request is counted (src/lib/usage.ts). A model at its limit is skipped;
 * when every model in the list is at its limit, this throws UsageLimitError with
 * a plain "try again in N minutes" message instead of sending more requests.
 */
export async function generateWithFallback(
  models: string[],
  params: Omit<GenerateContentParameters, "model">,
  timeoutMs = 15_000,
): Promise<GenerateContentResponse & { modelUsed: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set on the server");
  const ai = new GoogleGenAI({ apiKey });
  const all = [...new Set(models)];
  const verdicts = all.map((m) => [m, check(m)] as const);
  const ready = verdicts.filter(([, v]) => v.ok).map(([m]) => m);
  // Only "slow" pauses (timeouts, overload) are worth a retry when nothing else is free; limits and quota are not.
  const soft = verdicts.filter(([, v]) => !v.ok && v.reason === "slow").map(([m]) => m);
  const tryList = ready.length ? ready : soft;
  if (!tryList.length) {
    const wait = Math.min(...verdicts.map(([, v]) => (v.ok ? 0 : v.retryAfterMs)));
    console.warn(JSON.stringify({ severity: "WARNING", event: "gemini_limit", models: all, retryAfterMs: wait }));
    throw new UsageLimitError(wait);
  }
  let last: unknown;
  for (const model of tryList) {
    record(model);
    try {
      const res = await ai.models.generateContent({
        ...params,
        model,
        config: { ...params.config, httpOptions: { ...params.config?.httpOptions, timeout: timeoutMs, retryOptions: { attempts: 1 } } },
      });
      return Object.assign(res, { modelUsed: model });
    } catch (e) {
      last = e;
      const msg = String(e);
      const retryable = /429|RESOURCE_EXHAUSTED|quota|timed? ?out|abort|503|504|UNAVAILABLE|DEADLINE_EXCEEDED|overloaded/i.test(msg);
      if (!retryable) throw e;
      // Quota: wait what the API says (or 10 min). Timeouts/overload: try again in 2 min.
      const quota = /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
      const wait = Number(msg.match(/retry in (\d+)h/)?.[1] ?? 0) * 3600_000 + Number(msg.match(/(\d+)m[\d.]+s/)?.[1] ?? 0) * 60_000;
      if (quota) pause(model, Math.min(Math.max(wait, 600_000), 6 * 3600_000), "quota");
      else pause(model, 120_000, "slow");
      console.warn(JSON.stringify({ severity: "WARNING", event: "gemini_fallback", model, error: msg.slice(0, 200) }));
    }
  }
  // Every model we tried just ran out of quota: say so plainly.
  const after = all.map((m) => check(m)).filter((v) => !v.ok);
  if (after.length === all.length && after.every((v) => !v.ok && v.reason !== "slow")) {
    throw new UsageLimitError(Math.min(...after.map((v) => (v.ok ? 0 : v.retryAfterMs))));
  }
  throw last;
}
