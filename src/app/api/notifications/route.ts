import type { NextRequest } from "next/server";
import { onJob } from "@/lib/crew";
import { errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { Approval, Job } from "@/lib/types";
import { messagesFor } from "@/lib/voice-messages";

/**
 * What a technician's phone watches for sounds and notifications: the requests on their
 * jobs (to hear the approval or rejection) and the supervisor's recent messages to them.
 * Small on purpose: polled every few seconds on every technician screen.
 */
export async function GET(req: NextRequest) {
  try {
    const tech = req.nextUrl.searchParams.get("technicianId") ?? "";
    if (!/^[a-z0-9-]{1,60}$/.test(tech)) return json({ ok: false, error: "technicianId required" }, 400);
    const store = await getStore();
    const [approvals, jobs, messages] = await Promise.all([
      store.list<Approval>("approvals"),
      store.list<Job>("jobs"),
      messagesFor(tech),
    ]);
    const mine = new Set(jobs.filter((j) => onJob(j, tech)).map((j) => j.id));
    return json({
      approvals: approvals
        .filter((a) => mine.has(a.jobId) && !a.afterCommit)
        .map((a) => ({ id: a.id, jobId: a.jobId, jobNumber: a.jobNumber, type: a.type, status: a.status, beforeInr: a.beforeInr, afterInr: a.afterInr, decidedBy: a.decidedBy })),
      messages: messages
        .filter((m) => m.from === "supervisor")
        .slice(-20)
        .map((m) => ({ id: m.id, fromName: m.fromName, jobId: m.jobId, jobNumber: m.jobNumber, english: m.english, transcript: m.transcript, translations: m.translations, decision: m.decision })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
