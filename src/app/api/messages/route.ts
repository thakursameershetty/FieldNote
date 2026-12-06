import type { NextRequest } from "next/server";
import { ToolError } from "@/lib/closeout";
import { checkPin, errorResponse, json } from "@/lib/http";
import { allMessages, createVoiceMessage, messagesFor } from "@/lib/voice-messages";

/** ?technicianId= for a technician's phone; no filter (PIN) for the supervisor. */
export async function GET(req: NextRequest) {
  try {
    const tech = req.nextUrl.searchParams.get("technicianId");
    if (tech) return json({ messages: await messagesFor(tech) });
    if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
    return json({ messages: await allMessages() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** A recorded walkie-talkie message (multipart). Idempotent on idempotencyKey. */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const from = String(form.get("from") ?? "");
    const technicianId = String(form.get("technicianId") ?? "");
    const jobId = String(form.get("jobId") ?? "") || undefined;
    const idempotencyKey = String(form.get("idempotencyKey") ?? "");
    const durationSec = Number(form.get("durationSec") ?? 0);
    const audio = form.get("audio");
    const text = String(form.get("text") ?? "").trim();
    if ((from !== "supervisor" && from !== "technician") || !technicianId || !idempotencyKey || (!(audio instanceof Blob) && !text)) {
      throw new ToolError("from, technicianId, idempotencyKey and audio or text are required");
    }
    if (from === "supervisor" && !checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
    if (!(audio instanceof Blob)) {
      if (text.length > 1000) throw new ToolError("Message too long");
      const message = await createVoiceMessage({ idempotencyKey, from, technicianId, jobId, durationSec: 0, text });
      return json({ ok: true, message });
    }
    if (audio.size > 700_000) throw new ToolError("Message too long (20 seconds max)");
    const message = await createVoiceMessage({
      idempotencyKey,
      from,
      technicianId,
      jobId,
      durationSec,
      audio: Buffer.from(await audio.arrayBuffer()),
      mime: (audio.type || "audio/wav").split(";")[0],
    });
    return json({ ok: true, message });
  } catch (e) {
    return errorResponse(e);
  }
}
