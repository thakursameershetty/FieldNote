import { ThinkingLevel } from "@google/genai";
import { generateWithFallback } from "./gemini";
import { fastModel, noteModel } from "./live-config";
import { langByCode } from "./languages";
import { getStore } from "./store";
import { supervisorLanguage } from "./team-lang";
import type { Approval, Job } from "./types";
import { logLine } from "./util";

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    summary_local: { type: "string" },
    quote_english: { type: "string" },
  },
  required: ["summary", "summary_local", "quote_english"],
};

/**
 * Write the supervisor a short brief of the call behind a request: what the technician
 * found, what he did, and why he is asking. Runs after the request is created, so the
 * card appears at once and the brief fills in a few seconds later.
 */
const g = globalThis as unknown as { __fnSummaryTried?: Set<string> };
const tried = (g.__fnSummaryTried ??= new Set());

export async function summariseApproval(approvalId: string) {
  // One try per request (the request itself and the supervisor's list can both ask).
  if (tried.has(approvalId)) return;
  tried.add(approvalId);
  // Give the phone a moment to save the last lines of the call.
  await new Promise((r) => setTimeout(r, 1500));
  const store = await getStore();
  const ap = await store.get<Approval>("approvals", approvalId);
  if (!ap || ap.status !== "pending") return;
  const job = await store.get<Job>("jobs", ap.jobId);
  if (!job) return;
  const call = (job.transcript ?? [])
    .filter((l) => /[\p{L}\p{N}]/u.test(l.text))
    .slice(-30)
    .map((l) => `${l.role === "technician" ? "Technician" : l.role === "agent" ? "FieldNote" : "Note"}: ${l.text}`)
    .join("\n");
  const lang = await supervisorLanguage(store);
  const local = lang !== "en" ? langByCode(lang) : undefined;
  const started = Date.now();
  try {
    const res = await generateWithFallback(
      [fastModel(), noteModel()],
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You brief a home-appliance service supervisor in India who must decide on a request from technician ${ap.technicianName ?? "the technician"}.
Job #${ap.jobNumber}: ${job.appliance.label}. Complaint: ${job.complaint ?? "not given"}.
Bill: ${ap.customerNote ?? ""}. Request type: ${ap.type.replace("_", " ")}. Technician's words: "${ap.reasonQuote}".
Call (Telugu/Hindi/English, may be mis-transcribed):
${call || "(no transcript)"}

Return JSON:
- "summary": 1-2 short plain-English sentences: what he found, what he did, and why he is asking. Facts from the call only; no greetings, no advice.
- "summary_local": ${local ? `the same summary in ${local.name}, written in ${local.name} script (${local.native}), plain and natural, keeping part names and ₹ amounts as they are` : '""'}.
- "quote_english": the technician's words above, in English.`,
              },
            ],
          },
        ],
        config: { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
      },
      12_000,
    );
    const raw = JSON.parse(res.text ?? "{}");
    const fresh = await store.get<Approval>("approvals", approvalId);
    if (!fresh) return;
    await store.update("approvals", approvalId, {
      summary: String(raw.summary ?? "").trim() || undefined,
      quoteEnglish: String(raw.quote_english ?? "").trim() || undefined,
      ...(local && String(raw.summary_local ?? "").trim() ? { summaryLocal: String(raw.summary_local).trim(), summaryLang: lang } : {}),
    });
    logLine("approval_summary", { approvalId, model: res.modelUsed, latencyMs: Date.now() - started });
  } catch (e) {
    // The card still has the bill's facts; only the brief is missing.
    logLine("approval_summary", { approvalId, ok: false, error: String(e).slice(0, 200) });
  }
}

/**
 * The brief in another language, for the card's language toggle: older requests, or after
 * the supervisor changes their language. Saved on the request, so it is asked for once.
 */
export async function translateSummary(approvalId: string, lang: string) {
  const store = await getStore();
  const ap = await store.get<Approval>("approvals", approvalId);
  const target = langByCode(lang);
  if (!ap?.summary || !target || lang === "en") return null;
  if (ap.summaryLang === lang && ap.summaryLocal) return ap.summaryLocal;
  const res = await generateWithFallback(
    [fastModel(), noteModel()],
    {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Translate this note for an appliance-service supervisor into ${target.name}, in ${target.name} script (${target.native}). Plain and natural; keep part names and ₹ amounts as they are. Reply with the translation only.\n\n${ap.summary}`,
            },
          ],
        },
      ],
      config: { temperature: 0, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    },
    12_000,
  );
  const text = (res.text ?? "").trim();
  if (!text) return null;
  await store.update("approvals", approvalId, { summaryLocal: text, summaryLang: lang });
  logLine("approval_summary_translate", { approvalId, lang, model: res.modelUsed });
  return text;
}
