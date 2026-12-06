import type { EconomicsSettings, JobMetrics } from "./types";

export interface CostBreakdown {
  audioInInr: number;
  audioOutInr: number;
  tokensInr: number;
  noteInr: number;
  infraInr: number;
  messagingInr: number;
  totalInr: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** PRD §10: cost = (0.005 m_in + 0.018 m_out + 0.75 t_in/1e6 + 4.5 t_out/1e6 + c_note) × FX + c_infra + c_msg */
export function jobCost(m: Partial<JobMetrics>, e: EconomicsSettings): CostBreakdown {
  const fx = e.fxInrPerUsd;
  const audioInInr = ((m.audioInSec ?? 0) / 60) * e.liveAudioInUsdPerMin * fx;
  const audioOutInr = ((m.audioOutSec ?? 0) / 60) * e.liveAudioOutUsdPerMin * fx;
  const tokensInr =
    (((m.tokensIn ?? 0) * e.liveTextInUsdPerM) / 1e6 + ((m.tokensOut ?? 0) * e.liveTextOutUsdPerM) / 1e6) * fx;
  const noteInr =
    (((m.noteTokensIn ?? 0) * e.noteInUsdPerM) / 1e6 + ((m.noteTokensOut ?? 0) * e.noteOutUsdPerM) / 1e6) * fx;
  const infraInr = e.infraInrPerJob;
  const messagingInr = e.messagingInrPerJob;
  return {
    audioInInr: r2(audioInInr),
    audioOutInr: r2(audioOutInr),
    tokensInr: r2(tokensInr),
    noteInr: r2(noteInr),
    infraInr: r2(infraInr),
    messagingInr: r2(messagingInr),
    totalInr: r2(audioInInr + audioOutInr + tokensInr + noteInr + infraInr + messagingInr),
  };
}

export function valueSide(e: EconomicsSettings, avgCostInr: number) {
  const jobsPerMonth = e.jobsPerDay * e.workDaysPerMonth;
  const revenuePerJob = e.subscriptionInrPerMonth / jobsPerMonth;
  const marginPct = revenuePerJob > 0 ? ((revenuePerJob - avgCostInr) / revenuePerJob) * 100 : 0;
  const timeSavedInr = ((e.typedMinutesPerJob - e.spokenMinutesPerJob) / 60) * e.techHourlyInr;
  return {
    jobsPerMonth,
    revenuePerJob: r2(revenuePerJob),
    marginPct: Math.round(marginPct),
    costPerTechMonth: r2(avgCostInr * jobsPerMonth),
    timeSavedInr: r2(timeSavedInr),
  };
}
