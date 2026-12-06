import { ToolError } from "./closeout";
import { getStore } from "./store";
import { putBlob } from "./blobs";
import type { AskSupervisor } from "./schemas";
import type { Job, MessageMedia, Technician, VoiceMessage } from "./types";
import type { z } from "zod";
import { logLine, newId, nowIso } from "./util";

/**
 * The technician (through FieldNote) asks the supervisor something there's no bill for yet.
 * It lands in the supervisor's chat with that technician at once, with the camera picture
 * when there is one, marked as waiting for them. Their reply comes back as a message.
 */
export async function askSupervisor(jobId: string, args: z.infer<typeof AskSupervisor>) {
  const store = await getStore();
  const job = await store.get<Job>("jobs", jobId);
  if (!job) throw new ToolError("Job not found");
  const techId = args.technician_id || job.technicianId;
  const tech = await store.get<Technician>("technicians", techId);
  if (!tech) throw new ToolError("Technician not found");

  const id = newId("vm");
  const at = nowIso();
  const question = args.question.trim();
  const quote = args.quote?.trim();
  const media: MessageMedia[] = [];
  if (args.snapshot) {
    await putBlob("messageMedia", `${id}-0`, { data: Buffer.from(args.snapshot, "base64"), mime: "image/jpeg" });
    media.push({ n: 0, kind: "photo", mime: "image/jpeg" });
  }
  const msg: VoiceMessage = {
    id,
    from: "technician",
    fromName: tech.name,
    technicianId: tech.id,
    jobId: job.id,
    jobNumber: job.number,
    durationSec: 0,
    transcript: quote || question,
    english: question,
    notes: [],
    typed: true,
    ask: true,
    ...(media.length ? { media } : {}),
    createdAt: at,
  };
  await store.set("messages", id, msg as unknown as Record<string, unknown>);
  await store.update("jobs", job.id, {
    transcript: [...(job.transcript ?? []), { role: "system", text: `${tech.name} (asked): ${question}`, at }],
  });
  await store.set("events", newId("ev"), { jobId: job.id, action: "ask_supervisor", payload: { messageId: id, technicianId: tech.id }, transcriptExcerpt: question.slice(0, 200), at });
  logLine("ask_supervisor", { jobId: job.id, messageId: id, picture: media.length > 0 });
  return {
    ok: true,
    message_id: id,
    say_next: "In one short sentence, tell the technician it is with the supervisor now and they can carry on; you will pass on the reply when it comes.",
  };
}
