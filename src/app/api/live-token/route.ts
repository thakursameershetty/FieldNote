import { GoogleGenAI } from "@google/genai";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, json } from "@/lib/http";
import { liveConfig, liveModel } from "@/lib/live-config";
import { jobContextText, jobVocabulary } from "@/lib/job-context";
import { logLine } from "@/lib/util";
import { DEFAULT_VOICE, VOICE_IDS } from "@/lib/voices";
import { check, record, UsageLimitError } from "@/lib/usage";

const Body = z.object({
  jobId: z.string().min(1),
  voice: z.enum(VOICE_IDS).optional(),
  langs: z.array(z.string().max(8)).max(20).optional(),
  /** Reconnecting a call that is already going: counted, but never refused mid-call. */
  resume: z.boolean().optional(),
  /** The chat language the technician picked (a VARIANTS id, e.g. "hi" or "te-latn"); null = as they speak. */
  chatLang: z.string().max(12).nullish(),
});

/**
 * Mint a short-lived, single-use Live API token. The real key never leaves the
 * server; the token is locked to our model, tools and system instruction.
 */
export async function POST(req: NextRequest) {
  try {
    const { jobId, voice = DEFAULT_VOICE, langs, resume, chatLang } = Body.parse(await req.json());
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return json({ ok: false, error: "GEMINI_API_KEY is not set on the server" }, 503);

    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1alpha" } });
    const model = liveModel();
    const v = check(model);
    if (!v.ok && !resume) throw new UsageLimitError(v.retryAfterMs, "voice calls");
    const context = await jobContextText(jobId);
    if (!context) return json({ ok: false, error: "Job not found" }, 404);
    const config = liveConfig(context, await jobVocabulary(jobId), voice, langs, chatLang);
    const now = Date.now();
    record(model);
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60_000).toISOString(),
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        liveConnectConstraints: { model, config: config as never },
        httpOptions: { apiVersion: "v1alpha" },
      },
    });
    logLine("live_token", { jobId, model, voice, langs, chatLang });
    return json({ ok: true, token: token.name, model, config });
  } catch (e) {
    return errorResponse(e);
  }
}
