import { ThinkingLevel } from "@google/genai";
import { crewOf } from "./crew";
import { generateWithFallback } from "./gemini";
import { fastModel } from "./live-config";
import { getStore } from "./store";
import { langName, supervisorLanguage } from "./team-lang";
import type { Approval, Job, Technician, VoiceMessage } from "./types";
import { inr, logLine } from "./util";
import { listJobs } from "./jobs-list";

const TYPE: Record<Approval["type"], string> = {
  discount: "discount",
  warranty: "warranty claim",
  over_limit: "bill over the limit",
  stock_out: "part not in toolbox",
  review: "check before billing",
};
const WINDOW_MS = 12 * 3600_000;
/** Rewrite at most this often, however busy the team is (free-tier quota). */
const MIN_GAP_MS = 90_000;

type Cached = { key: string; text: string; at: number; by: "ai" | "plain"; lang: string };
/** One summary per location ("all" for everyone). */
const g = globalThis as unknown as { __spaceSummaries?: Map<string, Cached> };

/**
 * "Latest in the space" as a short paragraph for the supervisor: what needs them, who is on
 * what, what FieldNote saw on camera, what was said on the walkie. Written by the AI in the
 * supervisor's language, cached until something new happens; a plain version if the AI is out.
 */
export async function spaceSummary(location = "all") {
  const store = await getStore();
  const [allTechs, allJobs, allMessages, allApprovals, lang] = await Promise.all([
    store.list<Technician>("technicians"),
    listJobs(store),
    store.list<VoiceMessage>("messages"),
    store.list<Approval>("approvals"),
    supervisorLanguage(store),
  ]);
  // One location: only its people, their jobs, their requests and what was said to or by them.
  const techs = location === "all" ? allTechs : allTechs.filter((t) => t.team === location);
  const ids = new Set(techs.map((t) => t.id));
  const jobs = allJobs.filter((j) => crewOf(j).some((id) => ids.has(id)));
  const jobIds = new Set(jobs.map((j) => j.id));
  const messages = allMessages.filter((m) => location === "all" || ids.has(m.technicianId) || m.technicianId === "all" || m.technicianId === `team:${location}`);
  const approvals = allApprovals.filter((a) => jobIds.has(a.jobId));
  const since = Date.now() - WINDOW_MS;
  const recent = (iso?: string) => !!iso && new Date(iso).getTime() > since;
  const name = (id: string) => techs.find((t) => t.id === id)?.name ?? id;
  const jobNo = (id?: string) => jobs.find((j) => j.id === id)?.number;

  const pending = approvals.filter((a) => a.status === "pending");
  const msgs = messages.filter((m) => recent(m.createdAt)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-10);
  const findings = jobs
    .flatMap((j) => (j.findings ?? []).map((f) => ({ ...f, job: j })))
    .filter((f) => recent(f.at))
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-10);
  const billed = jobs.filter((j) => recent(j.committedAt ?? j.closedAt));
  const working = techs.map((t) => {
    const mine = jobs.filter((j) => crewOf(j).includes(t.id) && ["in_progress", "awaiting_approval", "assigned"].includes(j.status));
    // The job they're actually working on first; one waiting on the supervisor next.
    const now = mine.find((j) => j.status === "in_progress") ?? mine.find((j) => j.status === "awaiting_approval") ?? mine[0];
    return { t, now, left: mine.length };
  });

  // Facts, oldest first, one per line: what the paragraph is written from.
  const facts = [
    ...pending.map(
      (a) =>
        `WAITING FOR THE SUPERVISOR: ${a.technicianName ?? "a technician"} asks for a ${TYPE[a.type]} on job #${a.jobNumber ?? jobNo(a.jobId)}: ${inr(a.beforeInr)} → ${inr(a.afterInr)}.`,
    ),
    ...working.map(({ t, now, left }) =>
      now
        ? `${t.name}: ${now.status === "assigned" ? "next is" : "working on"} job #${now.number} (${now.appliance.label}, ${now.area}${now.technicianId !== t.id ? `, helping ${name(now.technicianId)}` : ""}); ${left} open job${left === 1 ? "" : "s"}.`
        : `${t.name}: free, no open jobs.`,
    ),
    ...findings.map((f) => `On camera, job #${f.job.number} (${f.technicianId ? name(f.technicianId) : name(f.job.technicianId)}): ${f.kind.replace("_", " ")}: ${f.text}.`),
    ...msgs.map(
      (m) =>
        `Walkie${m.jobNumber ? ` (job #${m.jobNumber})` : ""}: ${m.from === "supervisor" ? `supervisor to ${m.technicianId === "all" ? "everyone" : m.technicianId.startsWith("team:") ? `the ${m.technicianId.slice(5)} team` : name(m.technicianId)}` : `${m.fromName} to supervisor`}: ${m.english || m.transcript || "voice message"}`,
    ),
    billed.length ? `Billed today: ${billed.map((j) => `#${j.number}${j.draft?.totalInr ? ` ${inr(j.draft.totalInr)}` : ""}`).join(", ")}.` : "",
  ].filter(Boolean);

  const key = `${lang}|${facts.join("\n")}`;
  const cache = (g.__spaceSummaries ??= new Map());
  const c = cache.get(location);
  if (c && c.key === key) return { text: c.text, at: c.at, by: c.by, lang };
  // Something changed but we rewrote it a moment ago: keep that one for now.
  if (c && c.lang === lang && Date.now() - c.at < MIN_GAP_MS) return { text: c.text, at: c.at, by: c.by, lang, stale: true };

  const plain = plainSummary(pending.length, working, findings.length, msgs.length);
  let text = plain;
  let by: Cached["by"] = "plain";
  try {
    const res = await generateWithFallback(
      [fastModel()],
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You brief the supervisor of a home-appliance service team${location === "all" ? "" : ` (the ${location} location)`}. From the facts below, write ONE short paragraph (2 or 3 sentences, under 45 words; a busy person reads it in 10 seconds) on what's happening in the team right now.
- Start with whatever is waiting for the supervisor, if anything. Then only what matters: who is stuck or found something on camera, and anything said on the walkie that needs follow-up. Skip routine "X is on job Y" unless nothing else happened; never list everyone.
- Plain prose: no lists, no headings, no greeting, no markdown. Use names and job numbers. Amounts as ₹.
- Write in ${langName(lang)}${lang === "en" ? "" : ", in its own script, keeping technical words (AC, PCB, capacitor, gas, bill, job) in English as technicians say them"}.
- Use only these facts. Never add anything.

FACTS:
${facts.join("\n")}`,
              },
            ],
          },
        ],
        config: { temperature: 0.2, maxOutputTokens: 300, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
      },
      12_000,
    );
    const t = (res.text ?? "").replace(/\s+/g, " ").trim();
    if (t) {
      text = t;
      by = "ai";
    }
  } catch (e) {
    logLine("space_summary", { ok: false, error: String(e).slice(0, 200) });
  }
  cache.set(location, { key, text, at: Date.now(), by, lang });
  return { text, at: Date.now(), by, lang };
}

function plainSummary(pending: number, working: { t: Technician; now?: Job; left: number }[], findings: number, msgs: number) {
  const busy = working.filter((w) => w.now);
  return [
    pending ? `${pending} request${pending > 1 ? "s" : ""} waiting for you.` : "Nothing waiting for you.",
    busy.length ? `${busy.map((w) => `${w.t.name} is on #${w.now!.number}`).join(", ")}.` : "Everyone is free.",
    findings ? `${findings} thing${findings > 1 ? "s" : ""} logged on camera.` : "",
    msgs ? `${msgs} walkie message${msgs > 1 ? "s" : ""} today.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
