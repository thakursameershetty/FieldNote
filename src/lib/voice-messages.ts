import { ThinkingLevel } from "@google/genai";
import { generateWithFallback } from "./gemini";
import { ToolError } from "./closeout";
import { jobContextText, jobVocabulary } from "./job-context";
import { fastModel, noteModel } from "./live-config";
import { broadcastTeam, isBroadcast, reaches } from "./broadcast";
import { crewOf, onJob } from "./crew";
import { getStore } from "./store";
import { putBlob } from "./blobs";
import { LANGUAGES } from "./languages";
import { langName, mainLanguage, supervisorLanguage, supervisorProfile } from "./team-lang";
import type { Approval, Job, JobNote, Technician, VoiceMessage } from "./types";
import { inr, logLine, newId, nowIso } from "./util";
import { listJobs } from "./jobs-list";

/** Jobs that are still open: where notes from a team-wide message belong. */
const OPEN = new Set(["assigned", "in_progress", "awaiting_approval"]);

const PROMPT = () => `You are FieldNote, quietly listening to a short walkie-talkie voice message between a home-appliance service supervisor and a technician in India. They may speak any Indian language, English or a mix.
Return JSON:
- "transcript": exactly what was said, in the script it was spoken in.
- "english": one short English sentence with the gist.
- "notes": 0 to 3 short English facts or instructions that matter for the job, its bill or the team (for example "Supervisor approved 10% discount for this repeat customer", "Check gas pressure before closing", "Customer will pay by UPI"). Leave it empty for greetings or chit-chat. Never invent anything not said. Attribute each fact to the right person: the speaker is named below; "I"/"nenu"/"main" means the speaker, not the customer.
- "language": the code of the language mostly spoken, one of: ${LANGUAGES.map((l) => l.code).join(", ")}. Tenglish counts as "te", Hinglish as "hi".
- "translations": one entry per listener language listed below ("lang" = that code). "text" is the whole message as that listener should hear it: faithful to what was said, same meaning and tone, natural and short like a colleague talking, in that language's own script. Keep part names, model numbers, job numbers and rupee amounts exactly. Never add or drop facts.
- "decision": what the SUPERVISOR means about the pending request described below. "approved" for any go-ahead, in any language or mix, even short or casual: okay, ok, sare, sari, pampinchu, pampu, cheyyi, cheyyandi, apply cheyyi, approve, go ahead, fine, theek hai, haan, kar do, bhej do, send the bill. "rejected" for no, vaddu, ledu, nahi, mat karo, don't, cancel, too much. Otherwise "none". Speech recognition can garble the words; judge the intent. A technician's message is always "none".`;

const SCHEMA = {
  type: "object",
  properties: {
    transcript: { type: "string" },
    english: { type: "string" },
    notes: { type: "array", items: { type: "string" } },
    decision: { type: "string", enum: ["approved", "rejected", "none"] },
    language: { type: "string" },
    translations: {
      type: "array",
      items: { type: "object", properties: { lang: { type: "string" }, text: { type: "string" } }, required: ["lang", "text"] },
    },
  },
  required: ["transcript", "english", "notes", "decision", "language", "translations"],
};

export interface NewMessage {
  idempotencyKey: string;
  from: "supervisor" | "technician";
  technicianId: string;
  jobId?: string;
  durationSec: number;
  /** A recording, or typed text (one or the other). */
  audio?: Buffer;
  mime?: string;
  text?: string;
}

export async function createVoiceMessage(m: NewMessage): Promise<VoiceMessage> {
  const started = Date.now();
  const store = await getStore();
  const id = `vm-${m.idempotencyKey.replace(/[^\w-]/g, "").slice(0, 40)}`;
  const prior = await store.get<VoiceMessage>("messages", id);
  if (prior) return prior;

  const broadcast = isBroadcast(m.technicianId);
  const team = broadcastTeam(m.technicianId);
  const tech = broadcast ? null : await store.get<Technician>("technicians", m.technicianId);
  // A broadcast reaches everyone, or everyone at one location.
  const audience = broadcast ? (await store.list<Technician>("technicians")).filter((t) => reaches(m.technicianId, t)) : [];
  if (team && !audience.length) throw new ToolError("No one at that location");
  if (!broadcast && !tech) throw new ToolError("Technician not found");
  const job = m.jobId ? await store.get<Job>("jobs", m.jobId) : null;
  if (m.jobId && !job) throw new ToolError("Job not found");
  if (m.from === "technician" && broadcast) throw new ToolError("A technician message needs a technician");

  const pending = job ? (await store.list<Approval>("approvals", { jobId: job.id })).find((a) => a.status === "pending") : undefined;
  const fromName = m.from === "supervisor" ? (await supervisorProfile(store)).name : (tech?.name ?? "Technician");
  // Two or more on this job: everyone on it hears it, each in their own language.
  const crew = job ? (await Promise.all(crewOf(job).map((id) => store.get<Technician>("technicians", id)))).filter((t): t is Technician => !!t) : [];
  const others = crew.filter((t) => t.id !== tech?.id);

  // Who listens, in what language: the technician (or every technician, for a broadcast) hears
  // the supervisor in their own language; the supervisor reads technicians in theirs.
  const listenLangs = [
    ...new Set(
      m.from === "technician"
        ? [await supervisorLanguage(store), ...others.map(mainLanguage)]
        : broadcast
          ? audience.map(mainLanguage)
          : [mainLanguage(tech!), ...others.map(mainLanguage)],
    ),
  ].slice(0, 5);

  // What the AI hears with the audio.
  const context = [
    m.from === "supervisor"
      ? `Speaker: the supervisor, talking to ${broadcast ? (team ? `the whole ${team} team` : "the whole team, every location") : tech!.name}.`
      : `Speaker: technician ${tech!.name}, talking to the supervisor.`,
    job ? await jobContextText(job.id) : "Not about one job.",
    crew.length > 1 ? `Crew on this job: ${crew.map((t, i) => `${t.name}${i === 0 ? " (lead)" : ""}`).join(", ")}. All of them hear this message.` : "",
    pending
      ? `Pending request: ${pending.type.replace("_", " ")} on job #${pending.jobNumber ?? job?.number}, ${inr(pending.beforeInr)} → ${inr(pending.afterInr)}. Technician said: "${pending.reasonQuote}".`
      : "No pending request.",
    job ? `Words to expect: ${(await jobVocabulary(job.id)).slice(0, 60).join(", ")}.` : "",
    `Listener languages for "translations": ${listenLangs.map((c) => `${c} (${langName(c)})`).join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n");

  let out = {
    transcript: "",
    english: "",
    notes: [] as string[],
    decision: "none" as "approved" | "rejected" | "none",
    lang: undefined as string | undefined,
    translations: {} as Record<string, string>,
  };
  try {
    const res = await generateWithFallback([noteModel(), fastModel()], {
      contents: [
        {
          role: "user",
          parts: [
            { text: `${PROMPT()}\n\n${context}` },
            m.audio
              ? { inlineData: { mimeType: m.mime ?? "audio/wav", data: m.audio.toString("base64") } }
              : { text: `This message was TYPED, not spoken. "transcript" is exactly this text:\n${m.text}` },
          ],
        },
      ],
      config: { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    });
    const raw = JSON.parse(res.text ?? "{}");
    out = {
      transcript: String(raw.transcript ?? "").trim(),
      english: String(raw.english ?? "").trim(),
      notes: Array.isArray(raw.notes) ? raw.notes.map((n: unknown) => String(n).trim()).filter(Boolean).slice(0, 3) : [],
      decision: raw.decision === "approved" || raw.decision === "rejected" ? raw.decision : "none",
      lang: LANGUAGES.some((l) => l.code === raw.language) ? raw.language : undefined,
      translations: {},
    };
    // Only what a listener needs: their language, and not the one it was already spoken in.
    for (const t of Array.isArray(raw.translations) ? raw.translations : []) {
      const code = String(t?.lang ?? "");
      const text = String(t?.text ?? "").trim();
      if (text && listenLangs.includes(code) && code !== out.lang) out.translations[code] = text;
    }
  } catch (e) {
    // The voice still gets through; only the AI notes are missing.
    logLine("voice_message_ai", { ok: false, error: String(e) });
  }

  // Typed: the words are the words, whatever the model returned.
  if (m.text) {
    out.transcript = m.text;
    if (!out.english) out.english = m.text;
  }
  const at = nowIso();
  const msg: VoiceMessage = {
    id,
    from: m.from,
    fromName,
    technicianId: m.technicianId,
    jobId: job?.id,
    jobNumber: job?.number,
    durationSec: Math.round(m.durationSec * 10) / 10,
    transcript: out.transcript,
    english: out.english,
    notes: out.notes,
    ...(out.lang ? { lang: out.lang } : {}),
    ...(Object.keys(out.translations).length ? { translations: out.translations } : {}),
    ...(m.text ? { typed: true } : {}),
    createdAt: at,
  };

  // A spoken yes/no from the supervisor is only a suggestion: the supervisor's screen asks
  // "Approve ₹X?" and nothing changes until they tap. (Speech can be misheard; money can't be.)
  if (m.from === "supervisor" && pending && out.decision !== "none") {
    msg.suggestion = { approvalId: pending.id, intent: out.decision, totalInr: pending.afterInr };
  }

  if (m.audio) await putBlob("messageAudio", id, { data: m.audio, mime: m.mime ?? "audio/wav" });
  await store.set("messages", id, msg as unknown as Record<string, unknown>);

  // Notes go onto the job (or every open job of the team) so the agent knows them.
  const targets = job
    ? [job]
    : (await listJobs(store)).filter((j) => OPEN.has(j.status) && (broadcast ? audience.some((t) => onJob(j, t.id)) : onJob(j, m.technicianId)));
  for (const t of targets) {
    const fresh = await store.get<Job>("jobs", t.id);
    if (!fresh) continue;
    const notes: JobNote[] = out.notes.map((text) => ({ text, by: m.from, byName: fromName, at, messageId: id }));
    const said = out.transcript || out.english || "(voice message)";
    // (Typed messages are saved the same way, so the live agent sees them as the supervisor's words.)
    await store.update("jobs", t.id, {
      notes: [...(fresh.notes ?? []), ...notes],
      transcript: [...(fresh.transcript ?? []), { role: "system", text: `${fromName} (voice): ${said}`, at }],
    });
  }

  await store.set("events", newId("ev"), {
    jobId: job?.id ?? null,
    action: "voice_message",
    payload: { messageId: id, from: m.from, technicianId: m.technicianId, notes: out.notes, decision: msg.decision ?? null },
    transcriptExcerpt: out.transcript.slice(0, 200),
    at,
  });
  logLine("voice_message", { id, from: m.from, technicianId: m.technicianId, jobId: job?.id, notes: out.notes.length, lang: out.lang, translated: Object.keys(out.translations), latencyMs: Date.now() - started });
  return msg;
}

/** Messages a technician should see: theirs (both ways), team broadcasts, and anything said on a job they're on with others. */
export async function messagesFor(technicianId: string) {
  const store = await getStore();
  const [all, jobs, tech] = await Promise.all([
    store.list<VoiceMessage>("messages"),
    listJobs(store),
    store.get<Technician>("technicians", technicianId),
  ]);
  const mine = new Set(jobs.filter((j) => onJob(j, technicianId)).map((j) => j.id));
  const me = { id: technicianId, team: tech?.team ?? "" };
  return all
    .filter((m) => reaches(m.technicianId, me) || (m.jobId && mine.has(m.jobId))).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function allMessages() {
  const store = await getStore();
  return (await store.list<VoiceMessage>("messages")).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
