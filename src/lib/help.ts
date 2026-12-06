import { ToolError } from "./closeout";
import { isHelp } from "./jobs-list";
import { getStore } from "./store";
import type { Job, Technician } from "./types";
import { logLine, nowIso } from "./util";

/**
 * Start camera help that isn't about one of the technician's jobs. Kept as a "help" job so the
 * live call, findings and the chat history work as on any job; it never has a customer or a bill.
 * An unused session from the last two hours is reused, so tapping twice doesn't leave empty ones.
 */
export async function startHelp(technicianId: string) {
  const store = await getStore();
  const tech = await store.get<Technician>("technicians", technicianId);
  if (!tech) throw new ToolError("Technician not found");
  const mine = (await store.list<Job>("jobs")).filter((j) => isHelp(j) && j.technicianId === tech.id);
  const unused = mine.find((j) => !(j.transcript ?? []).length && !(j.findings ?? []).length && Date.now() - Date.parse(j.createdAt) < 2 * 3600_000);
  if (unused) return unused;

  const at = nowIso();
  const job: Job = {
    id: `help-${tech.id}-${Date.now().toString(36)}`,
    kind: "help",
    number: 0,
    customerId: "",
    technicianId: tech.id,
    appliance: { type: "ac", label: "Camera help" },
    area: tech.team,
    status: "in_progress",
    createdAt: at,
    startedAt: at,
  };
  await store.set("jobs", job.id, job as never);
  logLine("help_started", { jobId: job.id, technicianId: tech.id });
  return job;
}

/** A help session's title: what the technician first asked about, else what FieldNote saw. */
export function helpTitle(j: Job) {
  const first = (j.transcript ?? []).find((l) => l.role === "technician" && /[\p{L}\p{N}]/u.test(l.text))?.text;
  const t = first ?? j.findings?.[0]?.text ?? "Camera help";
  return t.length > 70 ? `${t.slice(0, 68).trimEnd()}…` : t;
}

/** The technician's past help sessions with something in them, newest first. */
export async function helpHistory(technicianId: string, limit = 6) {
  const store = await getStore();
  return (await store.list<Job>("jobs"))
    .filter((j) => isHelp(j) && j.technicianId === technicianId && ((j.transcript ?? []).length || (j.findings ?? []).length))
    .map((j) => {
      const lines = j.transcript ?? [];
      return {
        id: j.id,
        title: helpTitle(j),
        at: lines.at(-1)?.at ?? j.createdAt,
        findings: (j.findings ?? []).length,
      };
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, limit);
}
