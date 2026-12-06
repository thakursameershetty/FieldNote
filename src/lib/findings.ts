import { ToolError } from "./closeout";
import { getStore } from "./store";
import { putBlob } from "./blobs";
import type { Job, JobFinding, Technician } from "./types";
import { logLine, newId, nowIso } from "./util";
import type { LogFinding } from "./schemas";
import type { z } from "zod";

const KIND_LABEL: Record<JobFinding["kind"], string> = {
  fault: "Fault found",
  measurement: "Reading",
  part_needed: "Part needed",
  step_done: "Done",
  safety: "Safety",
  note: "Note",
};
export const findingLabel = (k: JobFinding["kind"]) => KIND_LABEL[k];

/**
 * FieldNote saw something on camera worth keeping: add it to the job's task track (with the
 * frame), so the supervisor sees the repair as it happens and the bill can be drafted from it.
 */
export async function logFinding(jobId: string, args: z.infer<typeof LogFinding>) {
  const store = await getStore();
  const job = await store.get<Job>("jobs", jobId);
  if (!job) throw new ToolError("Job not found");
  if (job.status === "closed") throw new ToolError("This job is already billed");

  const at = nowIso();
  let snapshotId: string | undefined;
  if (args.snapshot) {
    snapshotId = newId("snap");
    await putBlob("snapshots", snapshotId, { data: Buffer.from(args.snapshot, "base64"), mime: "image/jpeg" }, { jobId, at });
  }
  const tech = args.technician_id ? await store.get<Technician>("technicians", args.technician_id) : null;
  const finding: JobFinding = {
    id: newId("f"),
    kind: args.kind,
    text: args.text.trim(),
    ...(args.part_name?.trim() ? { partName: args.part_name.trim() } : {}),
    ...(snapshotId ? { snapshotId } : {}),
    ...(tech ? { technicianId: tech.id } : {}),
    at,
  };
  const findings = [...(job.findings ?? []), finding].slice(-60);
  await store.update("jobs", jobId, {
    findings,
    // Help started before anyone talked about the bill: the job is under way.
    ...(job.status === "assigned" ? { status: "in_progress", startedAt: job.startedAt ?? at } : {}),
  });
  await store.set("events", newId("ev"), {
    jobId,
    action: "ai_finding",
    payload: { findingId: finding.id, kind: finding.kind, technicianId: tech?.id ?? job.technicianId, snapshotId: snapshotId ?? null },
    transcriptExcerpt: finding.text,
    at,
  });
  logLine("ai_finding", { jobId, kind: finding.kind, snapshot: !!snapshotId });
  return {
    ok: true,
    finding_id: finding.id,
    logged: findings.length,
    say_next: "Logged on the job (the supervisor can see it). Carry on with the next step; don't read this out.",
  };
}
