import type { NextRequest } from "next/server";
import { z } from "zod";
import { decideApproval, decisionMessage } from "@/lib/closeout";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import { supervisorProfile } from "@/lib/team-lang";
import type { Approval, Job } from "@/lib/types";

/** The phone polls this while a job waits; once decided it carries the message for the live agent. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/approvals/[id]">) {
  try {
    const { id } = await ctx.params;
    const store = await getStore();
    const ap = await store.get<Approval>("approvals", id);
    if (!ap) return json({ ok: false, error: "Not found" }, 404);
    const job = await store.get<Job>("jobs", ap.jobId);
    return json({
      ok: true,
      approval: ap,
      totalInr: job?.draft?.totalInr ?? null,
      message: ap.status === "pending" ? null : decisionMessage(ap, job),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ decision: z.enum(["approved", "rejected"]) });

export async function POST(req: NextRequest, ctx: RouteContext<"/api/approvals/[id]">) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const { id } = await ctx.params;
    const { decision } = Body.parse(await req.json());
    const r = await decideApproval(id, decision, (await supervisorProfile(await getStore())).name);
    return json({ ok: true, ...r });
  } catch (e) {
    return errorResponse(e);
  }
}
