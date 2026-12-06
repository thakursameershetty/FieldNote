import type { NextRequest } from "next/server";
import { z } from "zod";
import { updateCrew } from "@/lib/dispatch";
import { checkPin, errorResponse, json } from "@/lib/http";

const Body = z
  .object({ technicianId: z.string().min(1).max(40).optional(), crew: z.array(z.string().min(1).max(40)).max(5).optional() })
  .refine((b) => b.technicianId || b.crew, "Say who works the job");

/** Change who works a job: the lead (before work starts) and/or the helpers (any time it's open). */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/dispatch/[id]">) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const { id } = await ctx.params;
    return json({ ok: true, job: await updateCrew(id, Body.parse(await req.json())) });
  } catch (e) {
    return errorResponse(e);
  }
}
