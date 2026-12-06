import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";

/**
 * generateContent that never hangs: each model gets a short timeout, and a
 * quota error (429) or timeout moves on to the next model in the list. Free-tier
 * keys run out of flash requests quickly; flash-lite usually still has room.
 */
// Models that just ran out of quota or timed out are skipped until this time (ms).
const g = globalThis as unknown as { __fnGeminiCooldown?: Map<string, number> };
const cooldown = (g.__fnGeminiCooldown ??= new Map());

export async function generateWithFallback(
  models: string[],
  params: Omit<GenerateContentParameters, "model">,
  timeoutMs = 15_000,
): Promise<GenerateContentResponse & { modelUsed: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set on the server");
  const ai = new GoogleGenAI({ apiKey });
  let last: unknown;
  const all = [...new Set(models)];
  const ready = all.filter((m) => (cooldown.get(m) ?? 0) < Date.now());
  for (const model of ready.length ? ready : all) {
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
      cooldown.set(model, Date.now() + (quota ? Math.min(Math.max(wait, 600_000), 6 * 3600_000) : 120_000));
      console.warn(JSON.stringify({ severity: "WARNING", event: "gemini_fallback", model, error: msg.slice(0, 200) }));
    }
  }
  throw last;
}
