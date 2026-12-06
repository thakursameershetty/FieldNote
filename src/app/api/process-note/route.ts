import { jobVocabulary } from "@/lib/job-context";
import type { NextRequest } from "next/server";
import { proposeCloseOut, ToolError } from "@/lib/closeout";
import { errorResponse, json } from "@/lib/http";
import { generateWithFallback } from "@/lib/gemini";
import { fastModel, noteModel } from "@/lib/live-config";
import { ProposeCloseOut, toolDeclarations } from "@/lib/schemas";
import { getStore } from "@/lib/store";
import type { Job } from "@/lib/types";
import { logLine, nowIso } from "@/lib/util";

const NOTE_PROMPT = `You are FieldNote. This is a voice note a home-appliance technician recorded with no signal, in Telugu, Hindi, English or a mix.
Extract the close-out for the job: fault, work done (short English), parts with quantities exactly as spoken, labour amount only if said, discount only if said, warranty claim only if said, and the languages used.
Parts are only things newly fitted. Cleaning, servicing, checking or adjusting (e.g. filter cleaning) is work_done with no part.
If the technician corrects himself, use the corrected version. If a spoken word sounds like a listed part, use that part's name.
Set confidence to "low" if any part, quantity or amount is unclear. Never invent parts or prices.
Also give "transcript": the note written out in the script it was spoken in.`;

/**
 * Offline path: a queued voice note becomes a CloseOutDraft (same shape as the
 * live path). Idempotent on the client's key so a replayed upload returns the
 * first result.
 */
export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const form = await req.formData();
    const jobId = String(form.get("jobId") ?? "");
    const key = String(form.get("idempotencyKey") ?? "");
    const durationSec = Number(form.get("durationSec") ?? 0);
    const audio = form.get("audio");
    if (!jobId || !key || !(audio instanceof Blob)) throw new ToolError("jobId, idempotencyKey and audio are required");

    const store = await getStore();
    const opKey = `note-${key}`;
    const prior = await store.get<{ result: unknown }>("ops", opKey);
    if (prior) return json({ ...(prior.result as object), replayed: true });

    const job = await store.get<Job>("jobs", jobId);
    if (!job) throw new ToolError("Job not found");
    if (job.kind === "help") throw new ToolError("Voice notes are for jobs. This is a help session.");
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new ToolError("GEMINI_API_KEY is not set on the server");

    const schemaProps = { ...toolDeclarations[0].parameters.properties } as Record<string, unknown>;
    delete schemaProps.job_id;
    const responseJsonSchema = {
      type: "object",
      properties: { ...schemaProps, transcript: { type: "string" } },
      required: ["fault", "work_done", "parts", "language_mix", "confidence", "transcript"],
    };

    const bytes = Buffer.from(await audio.arrayBuffer()).toString("base64");
    const mimeType = (audio.type || "audio/webm").split(";")[0];
    const res = await generateWithFallback([noteModel(), fastModel()], {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `${NOTE_PROMPT}\nJob #${job.number}: ${job.appliance.label} in ${job.area}. Complaint: ${job.complaint ?? "n/a"}.\nOur parts for this appliance: ${(await jobVocabulary(job.id)).join(", ")}.`,
            },
            { inlineData: { mimeType, data: bytes } },
          ],
        },
      ],
      config: { responseMimeType: "application/json", responseJsonSchema, temperature: 0 },
    });
    const raw = JSON.parse(res.text ?? "{}");
    const usage = res.usageMetadata;
    const tokensIn = usage?.promptTokenCount ?? Math.round(durationSec * 32 + 400);
    const tokensOut = usage?.candidatesTokenCount ?? 200;

    const args = ProposeCloseOut.parse({ ...raw, job_id: jobId, confidence: "high" });
    const proposal = await proposeCloseOut(args, "offline_note");
    const result = {
      ok: true,
      jobId,
      transcript: raw.transcript ?? "",
      lowConfidence: raw.confidence === "low",
      proposal,
      usage: { noteAudioSec: durationSec, noteTokensIn: tokensIn, noteTokensOut: tokensOut, estimated: !usage },
    };
    await store.set("ops", opKey, { result, at: nowIso() });
    if (raw.transcript) {
      const j = await store.get<Job>("jobs", jobId);
      await store.update("jobs", jobId, {
        transcript: [...(j?.transcript ?? []), { role: "technician", text: `Voice note: ${raw.transcript}`, at: nowIso() }],
      });
    }
    logLine("process_note", { jobId, durationSec, tokensIn, tokensOut, latencyMs: Date.now() - started });
    return json(result);
  } catch (e) {
    logLine("process_note", { ok: false, error: String(e), latencyMs: Date.now() - started });
    return errorResponse(e);
  }
}
