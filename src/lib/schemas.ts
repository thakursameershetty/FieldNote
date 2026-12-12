import { z } from "zod";
import { VARIANTS } from "./languages";

const lang = z.enum(["te", "hi", "en"]);

export const ProposeCloseOut = z.object({
  job_id: z.string().min(1),
  fault: z.string().min(1).max(200),
  work_done: z.string().min(1).max(300),
  parts: z
    .array(z.object({ spoken_name: z.string().min(1).max(80), qty: z.number().int().min(1).max(20) }))
    .max(10),
  time_spent_min: z.number().min(0).max(600).optional(),
  labour_charge_inr: z.number().min(0).max(20000).optional(),
  discount_pct: z.number().min(0).max(100).optional(),
  discount_reason_quote: z.string().max(300).optional(),
  warranty_claim: z.boolean().optional(),
  language_mix: z.array(lang).min(1).default(["en"]),
  confidence: z.enum(["high", "low"]).default("high"),
});
export type ProposeCloseOutArgs = z.infer<typeof ProposeCloseOut>;

export const CommitCloseOut = z.object({
  draft_id: z.string().min(1),
  yes_quote: z.string().max(200).default(""),
  idempotency_key: z.string().optional(),
});

export const RequestApproval = z.object({
  draft_id: z.string().min(1),
  type: z.enum(["discount", "warranty", "over_limit", "stock_out", "review"]),
  reason_quote: z.string().max(300).default(""),
});

export const SendInvoice = z.object({
  invoice_id: z.string().min(1),
  channel: z.enum(["whatsapp", "sms"]).default("whatsapp"),
});

export const FINDING_KINDS = ["fault", "measurement", "part_needed", "step_done", "safety", "note"] as const;
export const LogFinding = z.object({
  kind: z.enum(FINDING_KINDS),
  text: z.string().min(1).max(240),
  part_name: z.string().max(80).optional(),
  /** Added by the phone, never by the model: the camera frame (JPEG, base64). */
  snapshot: z.string().max(600_000).optional(),
  technician_id: z.string().max(40).optional(),
});

export const AskSupervisor = z.object({
  question: z.string().min(1).max(400),
  quote: z.string().max(400).optional(),
  /** Added by the phone, never by the model: the camera frame (JPEG, base64). */
  snapshot: z.string().max(600_000).optional(),
  technician_id: z.string().max(40).optional(),
});

export const LookupManual = z.object({ query: z.string().min(1).max(200) });

/** JSON Schema versions for the Live API function declarations. */
export const toolDeclarations = [
  {
    name: "propose_close_out",
    description:
      "Propose closing the current job from what the technician said. Validates parts against the catalogue and toolbox stock, prices the bill and checks guardrails. Writes only a draft; nothing is final until commit_close_out. Returns a short read-back to say aloud.",
    parameters: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "Job number, e.g. 2041" },
        fault: { type: "string", description: "Fault found, short English, e.g. 'Gas leak'" },
        work_done: { type: "string", description: "Work done, short English, e.g. 'Capacitor replaced'" },
        parts: {
          type: "array",
          description: "Parts used, as heard. Empty if none.",
          items: {
            type: "object",
            properties: {
              spoken_name: { type: "string", description: "Part name as spoken, e.g. 'capacitor'" },
              qty: { type: "integer", description: "Quantity used" },
            },
            required: ["spoken_name", "qty"],
          },
        },
        time_spent_min: { type: "number" },
        labour_charge_inr: { type: "number", description: "Only if the technician said a labour amount" },
        discount_pct: { type: "number", description: "0-100, only if the technician asked for a discount" },
        discount_reason_quote: { type: "string", description: "Technician's own words for the discount, original language" },
        warranty_claim: { type: "boolean" },
        language_mix: { type: "array", items: { type: "string", enum: ["te", "hi", "en"] } },
        confidence: {
          type: "string",
          enum: ["high", "low"],
          description: "low if any part, quantity or amount was unclear: then ask one question instead",
        },
      },
      required: ["job_id", "fault", "work_done", "parts", "language_mix", "confidence"],
    },
  },
  {
    name: "commit_close_out",
    description:
      "Commit a proposed draft after the technician clearly said yes. Updates the job, deducts toolbox stock and creates the invoice in one transaction. Safe to call twice.",
    parameters: {
      type: "object",
      properties: {
        draft_id: { type: "string" },
        yes_quote: { type: "string", description: "The technician's yes, in their words, e.g. 'Haa, pampu'" },
      },
      required: ["draft_id", "yes_quote"],
    },
  },
  {
    name: "request_approval",
    description:
      "Send the draft to the supervisor. Use it when propose_close_out says needs_approval, or with type \"review\" whenever the technician asks to check with the supervisor, manager or team lead before billing. Returns at once; the decision arrives later as a message.",
    parameters: {
      type: "object",
      properties: {
        draft_id: { type: "string" },
        type: { type: "string", enum: ["discount", "warranty", "over_limit", "stock_out", "review"] },
        reason_quote: { type: "string", description: "Technician's own words" },
      },
      required: ["draft_id", "type", "reason_quote"],
    },
  },
  {
    name: "log_finding",
    description:
      "While helping on camera or talking through a repair: add one fact to the job's task track. The supervisor sees it at once, with the camera picture. Use for a confirmed fault, a reading, a part that needs replacing, a repair step completed, or a safety issue. One short English sentence; never chit-chat or guesses.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["fault", "measurement", "part_needed", "step_done", "safety", "note"] },
        text: { type: "string", description: "Short English, e.g. 'Run capacitor bulging, 35/5 µF' or 'Condenser coil cleaned'" },
        part_name: { type: "string", description: "For part_needed: the part, as named in our parts list if possible" },
      },
      required: ["kind", "text"],
    },
  },
  {
    name: "ask_supervisor",
    description:
      "Put a question or problem from the technician in front of the supervisor right now (their chat, with the current camera picture). Use whenever the technician wants the supervisor to look, decide or advise and there is no bill to approve yet: which part to replace, is it safe, the customer is asking for something, stuck. The supervisor's reply arrives later as a WALKIE-TALKIE MESSAGE.",
    parameters: {
      type: "object",
      properties: {
        question: { type: "string", description: "Short English: what the supervisor needs to know or decide, with what you saw, e.g. 'Plastic melted near the indoor unit drain. Which parts should Ravi replace?'" },
        quote: { type: "string", description: "The technician's own words" },
      },
      required: ["question"],
    },
  },
  {
    name: "set_language",
    description:
      "Call when the technician asks you to talk in another language or script, e.g. 'Telugu lo matladu', 'Hindi mein bolo', 'talk in English', 'English letters lo raayi'. Switches their chat to it. Then answer in that language and keep to it until they ask again.",
    parameters: {
      type: "object",
      properties: {
        language: {
          type: "string",
          enum: Object.keys(VARIANTS),
          description: "te = Telugu script, te-latn = Tenglish (Telugu in English letters), hi = Hindi script, hi-latn = Hinglish, en = English; the same pattern for the other languages.",
        },
      },
      required: ["language"],
    },
  },
  {
    name: "send_invoice",
    description: "Mark the invoice sent and prepare the WhatsApp summary for the customer.",
    parameters: {
      type: "object",
      properties: {
        invoice_id: { type: "string" },
        channel: { type: "string", enum: ["whatsapp", "sms"] },
      },
      required: ["invoice_id", "channel"],
    },
  },
] as const;
