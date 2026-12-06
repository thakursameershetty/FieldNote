import type { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { Job } from "@/lib/types";

const Body = z.object({
  lines: z.array(z.object({ role: z.enum(["technician", "agent", "system"]), text: z.string().max(2000), at: z.string() })).max(200),
});

/** Append finished transcript lines to the job. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/jobs/[id]/transcript">) {
  try {
    const { id } = await ctx.params;
    const { lines } = Body.parse(await req.json());
    const store = await getStore();
    await store.transaction(async (tx) => {
      const job = await tx.get<Job>("jobs", id);
      if (!job) throw new Error("Job not found");
      tx.update("jobs", id, { transcript: [...(job.transcript ?? []), ...lines].slice(-300) });
    });
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
