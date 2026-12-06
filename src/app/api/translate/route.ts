import { ThinkingLevel } from "@google/genai";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, json } from "@/lib/http";
import { generateWithFallback } from "@/lib/gemini";
import { fastModel, noteModel } from "@/lib/live-config";
import { TARGETS } from "@/lib/translate";

const Body = z.object({
  target: z.enum(Object.keys(TARGETS) as [string, ...string[]]),
  texts: z.array(z.string().max(1200)).min(1).max(40),
});

// Small server-side cache: the same line is often asked for again (poll, other tab).
const g = globalThis as unknown as { __fnTranslate?: Map<string, string> };
const cache = (g.__fnTranslate ??= new Map());

/**
 * Display-only translation of conversation lines. The stored transcript is
 * never changed; the phone shows this next to a "show original" toggle.
 */
export async function POST(req: NextRequest) {
  try {
    const { target, texts } = Body.parse(await req.json());
    const key = (t: string) => `${target}|${t}`;
    const missing = [...new Set(texts.filter((t) => !cache.has(key(t))))];
    if (missing.length) {
      const res = await generateWithFallback([fastModel(), noteModel()], {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Translate each line for a home-appliance technician in India into ${TARGETS[target].prompt}
Rules: keep the meaning exact and the tone casual and short. Keep technical words in English (capacitor, PCB, gas, relay, compressor, filter, service, bill, warranty, discount, UPI). Keep names, job numbers and amounts (₹850) exactly. If a line is already in the target, return it unchanged. Return the same number of lines, in order.
Lines (JSON): ${JSON.stringify(missing)}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: { type: "object", properties: { lines: { type: "array", items: { type: "string" } } }, required: ["lines"] },
          temperature: 0,
          // Plain translation/extraction: no thinking, so it answers in a second or two.
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
      const out = (JSON.parse(res.text ?? "{}").lines ?? []) as string[];
      missing.forEach((t, i) => {
        const tr = typeof out[i] === "string" && out[i].trim() ? out[i].trim() : t;
        cache.set(key(t), tr);
      });
      if (cache.size > 5000) cache.clear();
    }
    return json({ ok: true, texts: texts.map((t) => cache.get(key(t)) ?? t) });
  } catch (e) {
    return errorResponse(e);
  }
}
