import type { NextRequest } from "next/server";
import { z } from "zod";
import { loadSettings } from "@/lib/closeout";
import { jobCost } from "@/lib/economics";
import { errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { Job, JobMetrics } from "@/lib/types";
import { logLine } from "@/lib/util";

const Body = z.object({
  audioInSec: z.number().min(0).default(0),
  audioOutSec: z.number().min(0).default(0),
  tokensIn: z.number().min(0).default(0),
  tokensOut: z.number().min(0).default(0),
  tokensEstimated: z.boolean().default(false),
  noteAudioSec: z.number().min(0).optional(),
  noteTokensIn: z.number().min(0).optional(),
  noteTokensOut: z.number().min(0).optional(),
  bargeIns: z.array(z.number()).max(50).optional(),
});

/** Add one session's (or one offline note's) usage to the job and recompute its cost. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/jobs/[id]/metrics">) {
  try {
    const { id } = await ctx.params;
    const m = Body.parse(await req.json());
    const store = await getStore();
    const settings = await loadSettings(store);
    const metrics = await store.transaction(async (tx) => {
      const job = await tx.get<Job>("jobs", id);
      if (!job) throw new Error("Job not found");
      const prev: JobMetrics = job.metrics ?? { audioInSec: 0, audioOutSec: 0, tokensIn: 0, tokensOut: 0, tokensEstimated: false, sessions: 0 };
      const next: JobMetrics = {
        audioInSec: prev.audioInSec + m.audioInSec,
        audioOutSec: prev.audioOutSec + m.audioOutSec,
        tokensIn: prev.tokensIn + m.tokensIn,
        tokensOut: prev.tokensOut + m.tokensOut,
        tokensEstimated: prev.tokensEstimated || m.tokensEstimated,
        noteAudioSec: (prev.noteAudioSec ?? 0) + (m.noteAudioSec ?? 0),
        noteTokensIn: (prev.noteTokensIn ?? 0) + (m.noteTokensIn ?? 0),
        noteTokensOut: (prev.noteTokensOut ?? 0) + (m.noteTokensOut ?? 0),
        sessions: prev.sessions + (m.audioInSec > 0 ? 1 : 0),
        bargeIns: [...(prev.bargeIns ?? []), ...(m.bargeIns ?? [])].slice(-50),
      };
      next.costInr = jobCost(next, settings.economics).totalInr;
      tx.update("jobs", id, { metrics: next });
      return next;
    });
    logLine("session_end", { jobId: id, ...m, costInr: metrics.costInr });
    return json({ ok: true, metrics, cost: jobCost(metrics, settings.economics) });
  } catch (e) {
    return errorResponse(e);
  }
}
