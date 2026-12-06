import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/http";
import { jobView } from "@/lib/queries";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/jobs/[id]">) {
  try {
    const { id } = await ctx.params;
    const v = await jobView(id);
    return v ? json(v) : json({ ok: false, error: "Job not found" }, 404);
  } catch (e) {
    return errorResponse(e);
  }
}
