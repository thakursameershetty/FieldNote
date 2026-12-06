import { ThinkingLevel } from "@google/genai";
import { ToolError } from "./closeout";
import { generateWithFallback } from "./gemini";
import { jobContextText } from "./job-context";
import { langByCode } from "./languages";
import { fastModel, noteModel } from "./live-config";
import { getStore } from "./store";
import { supervisorLanguage } from "./team-lang";
import type { Job, JobNote, MessageMedia, Technician, VoiceMessage } from "./types";
import { logLine, newId, nowIso } from "./util";

export const MAX_ITEMS = 6;
export const MAX_PHOTO_BYTES = 4_000_000;
export const MAX_VIDEO_BYTES = 15_000_000; // keep in step with MAX_VIDEO_BYTES in components/Media.tsx
export const MAX_TOTAL_BYTES = 40_000_000;

export interface NewMediaItem {
  kind: "photo" | "video";
  mime: string;
  data: Buffer;
  width?: number;
  height?: number;
  durationSec?: number;
  poster?: Buffer;
}

const mediaKey = (messageId: string, n: number, poster = false) => `${messageId}-${n}${poster ? "-poster" : ""}`;

/** One stored photo, video or video still, for the media route. */
export async function getMedia(messageId: string, n: number, poster = false) {
  const store = await getStore();
  const d = await store.get<{ data: string; mime: string }>("messageMedia", mediaKey(messageId, n, poster));
  return d ? { data: Buffer.from(d.data, "base64"), mime: d.mime } : null;
}

const count = (items: { kind: string }[]) => {
  const photos = items.filter((i) => i.kind === "photo").length;
  const videos = items.length - photos;
  return [photos && `${photos} photo${photos > 1 ? "s" : ""}`, videos && `${videos} video${videos > 1 ? "s" : ""}`].filter(Boolean).join(" and ");
};

/**
 * Photos and videos from the field, sent by a technician to the supervisor (in that
 * technician's thread, tied to the job). Saved at once; the AI's look at them follows.
 */
export async function createMediaMessage(m: {
  idempotencyKey: string;
  technicianId: string;
  jobId?: string;
  caption: string;
  items: NewMediaItem[];
}): Promise<VoiceMessage> {
  const store = await getStore();
  const id = `vm-${m.idempotencyKey.replace(/[^\w-]/g, "").slice(0, 40)}`;
  const prior = await store.get<VoiceMessage>("messages", id);
  if (prior) return prior;
  if (!m.items.length) throw new ToolError("Add a photo or video");
  if (m.items.length > MAX_ITEMS) throw new ToolError(`Up to ${MAX_ITEMS} at a time`);

  const tech = await store.get<Technician>("technicians", m.technicianId);
  if (!tech) throw new ToolError("Technician not found");
  const job = m.jobId ? await store.get<Job>("jobs", m.jobId) : null;
  if (m.jobId && !job) throw new ToolError("Job not found");
  // Firestore documents hold 1 MB: fine for photos, not for videos.
  if (process.env.DATA_BACKEND === "firestore" && m.items.some((i) => i.data.length > 700_000)) {
    throw new ToolError("Videos are too big for this server's storage. Send photos, or a very short video.");
  }

  const media: MessageMedia[] = [];
  for (const [n, it] of m.items.entries()) {
    await store.set("messageMedia", mediaKey(id, n), { data: it.data.toString("base64"), mime: it.mime });
    if (it.poster) await store.set("messageMedia", mediaKey(id, n, true), { data: it.poster.toString("base64"), mime: "image/jpeg" });
    media.push({
      n,
      kind: it.kind,
      mime: it.mime,
      ...(it.width ? { width: Math.round(it.width) } : {}),
      ...(it.height ? { height: Math.round(it.height) } : {}),
      ...(it.durationSec ? { durationSec: Math.round(it.durationSec * 10) / 10 } : {}),
      ...(it.poster ? { poster: true } : {}),
    });
  }

  const at = nowIso();
  const caption = m.caption.trim().slice(0, 500);
  const msg: VoiceMessage = {
    id,
    from: "technician",
    fromName: tech.name,
    technicianId: tech.id,
    jobId: job?.id,
    jobNumber: job?.number,
    durationSec: 0,
    transcript: caption,
    english: "",
    notes: [],
    media,
    createdAt: at,
  };
  await store.set("messages", id, msg as unknown as Record<string, unknown>);

  if (job) {
    const fresh = await store.get<Job>("jobs", job.id);
    if (fresh) {
      await store.update("jobs", job.id, {
        transcript: [...(fresh.transcript ?? []), { role: "system", text: `${tech.name} (photos): sent ${count(m.items)} to the supervisor${caption ? `: ${caption}` : ""}`, at }],
      });
    }
  }
  await store.set("events", newId("ev"), {
    jobId: job?.id ?? null,
    action: "media_message",
    payload: { messageId: id, technicianId: tech.id, photos: media.filter((x) => x.kind === "photo").length, videos: media.filter((x) => x.kind === "video").length },
    transcriptExcerpt: caption.slice(0, 200),
    at,
  });
  logLine("media_message", { id, technicianId: tech.id, jobId: job?.id, items: media.length, bytes: m.items.reduce((s, i) => s + i.data.length, 0) });

  void describeMedia(id, m.items).catch(() => undefined);
  return msg;
}

const SCHEMA = {
  type: "object",
  properties: {
    english: { type: "string" },
    local: { type: "string" },
    notes: { type: "array", items: { type: "string" } },
  },
  required: ["english", "local", "notes"],
};

/**
 * What the supervisor should see in the pictures, in a line or two (and in their language),
 * plus facts worth keeping on the job. Photos and video stills go to the model; a short
 * video goes whole. Runs after sending, so the photos show at once.
 */
async function describeMedia(messageId: string, items: NewMediaItem[]) {
  const store = await getStore();
  const msg = await store.get<VoiceMessage>("messages", messageId);
  if (!msg) return;
  const lang = await supervisorLanguage(store);
  const local = lang !== "en" ? langByCode(lang) : undefined;
  const context = msg.jobId ? await jobContextText(msg.jobId) : null;

  const parts = items.flatMap((it) => {
    if (it.kind === "photo") return [{ inlineData: { mimeType: it.mime, data: it.data.toString("base64") } }];
    if (it.data.length <= 12_000_000) return [{ inlineData: { mimeType: it.mime === "video/quicktime" ? "video/mov" : it.mime, data: it.data.toString("base64") } }];
    return it.poster ? [{ inlineData: { mimeType: "image/jpeg", data: it.poster.toString("base64") } }] : [];
  });
  if (!parts.length) return;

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
                text: `A home-appliance technician in India sent these photos/videos from a job to the supervisor.
${context ? `Job:\n${context}\n` : ""}${msg.transcript ? `Technician's note: "${msg.transcript}"\n` : ""}
Return JSON:
The technician's note is context, not evidence: describe only what you can actually see. If the pictures don't show what the note claims, say so plainly.
- "english": 1-2 short plain sentences for the supervisor: what the pictures show that matters for the repair (the part, its condition, damage, model plate, readings, the site). Only what is visible; say "unclear" rather than guess.
- "local": ${local ? `the same in ${local.name}, in ${local.name} script (${local.native}), keeping part names and numbers as they are` : '""'}.
- "notes": 0-2 short facts SEEN in the pictures worth keeping on the job (e.g. "Model plate: LG FHM1207ZDL", "Capacitor bulged"). Never repeat the note as a fact. Empty if nothing definite.`,
              },
              ...parts,
            ],
          },
        ],
        config: { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
      },
      30_000,
    );
    const raw = JSON.parse(res.text ?? "{}") as { english?: string; local?: string; notes?: string[] };
    const english = String(raw.english ?? "").trim();
    const notes = (raw.notes ?? []).map((n) => String(n).trim()).filter(Boolean).slice(0, 2);
    const localText = String(raw.local ?? "").trim();
    await store.update("messages", messageId, {
      english,
      notes,
      ...(local && localText ? { translations: { [lang]: localText } } : {}),
    });
    if (msg.jobId && notes.length) {
      const job = await store.get<Job>("jobs", msg.jobId);
      if (job) {
        const add: JobNote[] = notes.map((text) => ({ text, by: "technician", byName: msg.fromName, at: nowIso(), messageId }));
        await store.update("jobs", job.id, { notes: [...(job.notes ?? []), ...add] });
      }
    }
    logLine("media_describe", { messageId, model: res.modelUsed, notes: notes.length, latencyMs: Date.now() - started });
  } catch (e) {
    logLine("media_describe", { messageId, ok: false, error: String(e).slice(0, 200) });
  }
}
