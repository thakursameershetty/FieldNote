import { loadSettings } from "@/lib/closeout";
import { jobCost, valueSide } from "@/lib/economics";
import { errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { Job } from "@/lib/types";

export async function GET() {
  try {
    const store = await getStore();
    const [jobs, settings] = await Promise.all([store.list<Job>("jobs"), loadSettings(store)]);
    const rows = jobs
      .filter((j) => j.metrics)
      .map((j) => {
        const cost = jobCost(j.metrics!, settings.economics);
        const start = j.startedAt ? Date.parse(j.startedAt) : null;
        const end = j.committedAt ? Date.parse(j.committedAt) : null;
        return {
          jobId: j.id,
          number: j.number,
          appliance: j.appliance.label,
          status: j.status,
          source: j.source ?? j.draft?.source ?? "live",
          audioInSec: j.metrics!.audioInSec,
          audioOutSec: j.metrics!.audioOutSec,
          noteAudioSec: j.metrics!.noteAudioSec ?? 0,
          tokensIn: j.metrics!.tokensIn + (j.metrics!.noteTokensIn ?? 0),
          tokensOut: j.metrics!.tokensOut + (j.metrics!.noteTokensOut ?? 0),
          tokensEstimated: j.metrics!.tokensEstimated,
          timeToCloseSec: start && end ? Math.round((end - start) / 1000) : null,
          cost,
        };
      })
      .sort((a, b) => a.number - b.number);
    const avg = rows.length ? rows.reduce((s, r) => s + r.cost.totalInr, 0) / rows.length : 0;
    // With no measured jobs yet, show the PRD's worked example as the projection.
    const reference = jobCost(
      { audioInSec: 150, audioOutSec: 42, tokensIn: 3000, tokensOut: 500 },
      settings.economics,
    );
    const basis = rows.length ? avg : reference.totalInr;
    return json({
      rows,
      averageInr: Math.round(avg * 100) / 100,
      reference,
      basisInr: basis,
      basisMeasured: rows.length > 0,
      value: valueSide(settings.economics, basis),
      economics: settings.economics,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
