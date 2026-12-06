import type { NextRequest } from "next/server";
import { z } from "zod";
import { createJob, dispatchBoard } from "@/lib/dispatch";
import { checkPin, errorResponse, json } from "@/lib/http";

/** Supervisor's job board: every job, every technician. */
export async function GET(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    return json({ ok: true, ...(await dispatchBoard()) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({
  customerName: z.string().min(1).max(80),
  area: z.string().max(80).default(""),
  applianceType: z.enum(["ac", "refrigerator", "washing_machine"]),
  brand: z.string().max(40).optional(),
  model: z.string().max(60).optional(),
  complaint: z.string().min(1).max(300),
  technicianId: z.string().min(1).max(40),
  crew: z.array(z.string().min(1).max(40)).max(5).optional(),
});

/** New jobs (one, or several the supervisor confirmed at once), straight onto technicians' Today lists. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const body = await req.json();
    const list = z.object({ jobs: z.array(Body).min(1).max(10) }).safeParse(body);
    const inputs = list.success ? list.data.jobs : [Body.parse(body)];
    const jobs = [];
    for (const input of inputs) jobs.push(await createJob(input));
    return json({ ok: true, job: jobs[0], jobs });
  } catch (e) {
    return errorResponse(e);
  }
}
