import { loadSettings } from "./closeout";
import { jobCost, valueSide } from "./economics";
import { getStore } from "./store";
import type { Approval, ApprovalType, Invoice, Job, Technician } from "./types";
import { listJobs } from "./jobs-list";

export const APPROVAL_LABEL: Record<ApprovalType, string> = {
  discount: "Discount",
  warranty: "Warranty",
  over_limit: "Over limit",
  stock_out: "Part missing",
  review: "Check bill",
};

/** Same numbers every time for the same day and person: sample history must not jump on refresh. */
function rand(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface DayRow {
  date: string;
  /** Earlier days are sample data for the demo; today is measured. */
  sample: boolean;
  jobs: Record<string, number>;
  billedInr: number;
}

/**
 * The supervisor's analytics. Today comes from the live store. The 13 days before it are
 * generated sample history (clearly flagged), so the trends have something to show in a demo.
 */
export async function analytics(now = new Date(), location = "all") {
  const store = await getStore();
  const [allTechs, allJobs, allInvoices, allApprovals, settings] = await Promise.all([
    store.list<Technician>("technicians"),
    listJobs(store),
    store.list<Invoice>("invoices"),
    store.list<Approval>("approvals"),
    loadSettings(store),
  ]);
  // One location: its people and the jobs they lead (that's who bills them).
  const techs = location === "all" ? allTechs : allTechs.filter((t) => t.team === location);
  const ids = new Set(techs.map((t) => t.id));
  const jobs = allJobs.filter((j) => ids.has(j.technicianId));
  const jobIds = new Set(jobs.map((j) => j.id));
  const invoices = allInvoices.filter((i) => jobIds.has(i.jobId));
  const approvals = allApprovals.filter((a) => jobIds.has(a.jobId));
  techs.sort((a, b) => a.name.localeCompare(b.name));
  const today = dayKey(now);
  const techOf = new Map(jobs.map((j) => [j.id, j.technicianId]));
  const isDone = (j: Job) => j.status === "closed" || j.status === "ready_to_close";

  // Days: 13 sample, then today (measured).
  const days: DayRow[] = [];
  for (let back = 13; back >= 1; back--) {
    const d = new Date(now);
    d.setDate(d.getDate() - back);
    const sunday = d.getDay() === 0;
    const row: DayRow = { date: dayKey(d), sample: true, jobs: {}, billedInr: 0 };
    for (const t of techs) {
      // No made-up history for someone who joined after that day.
      if (t.createdAt && t.createdAt.slice(0, 10) > row.date) continue;
      const r = rand(`${row.date}|${t.id}`);
      const n = sunday ? Math.floor(r() * 3) : 3 + Math.floor(r() * 4);
      row.jobs[t.id] = n;
      for (let k = 0; k < n; k++) row.billedInr += Math.round((900 + r() * 4200) / 10) * 10;
    }
    days.push(row);
  }
  const todayRow: DayRow = { date: today, sample: false, jobs: {}, billedInr: 0 };
  for (const t of techs) todayRow.jobs[t.id] = jobs.filter((j) => j.technicianId === t.id && isDone(j)).length;
  todayRow.billedInr = invoices.filter((i) => i.status === "sent").reduce((s, i) => s + i.totalInr, 0);
  days.push(todayRow);

  // Requests by type over the same 14 days: sample history plus today's real ones.
  const byType = (Object.keys(APPROVAL_LABEL) as ApprovalType[]).map((type) => {
    const r = rand(`approvals|${type}|${today}`);
    const base = { discount: 14, warranty: 9, over_limit: 6, stock_out: 7, review: 5 }[type];
    const sampleTotal = Math.round(base * (0.8 + r() * 0.4));
    const sampleRejected = Math.round(sampleTotal * (type === "discount" ? 0.3 : type === "over_limit" ? 0.2 : 0.1));
    const real = approvals.filter((a) => a.type === type);
    return {
      type,
      label: APPROVAL_LABEL[type],
      approved: sampleTotal - sampleRejected + real.filter((a) => a.status === "approved").length,
      rejected: sampleRejected + real.filter((a) => a.status === "rejected").length,
      pending: real.filter((a) => a.status === "pending").length,
    };
  });
  const waits = approvals.filter((a) => a.decidedAt).map((a) => (Date.parse(a.decidedAt!) - Date.parse(a.createdAt)) / 60000);

  // Today, per technician.
  const todayByTech = techs.map((t) => {
    const mine = jobs.filter((j) => j.technicianId === t.id);
    return {
      id: t.id,
      name: t.name,
      done: mine.filter(isDone).length,
      active: mine.filter((j) => j.status === "in_progress" || j.status === "awaiting_approval").length,
      notStarted: mine.filter((j) => j.status === "assigned").length,
      billedInr: invoices.filter((i) => i.status === "sent" && techOf.get(i.jobId) === t.id).reduce((s, i) => s + i.totalInr, 0),
    };
  });

  // What one job costs to run on Gemini: measured average, else the worked example.
  const measured = jobs.filter((j) => j.metrics).map((j) => jobCost(j.metrics!, settings.economics));
  const avg = (k: keyof (typeof measured)[number]) => (measured.length ? measured.reduce((s, c) => s + c[k], 0) / measured.length : 0);
  const reference = jobCost({ audioInSec: 150, audioOutSec: 42, tokensIn: 3000, tokensOut: 500 }, settings.economics);
  const cost = measured.length
    ? { audioInInr: avg("audioInInr"), audioOutInr: avg("audioOutInr"), tokensInr: avg("tokensInr"), noteInr: avg("noteInr"), infraInr: avg("infraInr"), messagingInr: avg("messagingInr"), totalInr: avg("totalInr") }
    : reference;

  return {
    techs: techs.map((t) => ({ id: t.id, name: t.name })),
    days,
    byType,
    approvalWaitMin: waits.length ? waits.reduce((s, w) => s + w, 0) / waits.length : null,
    pendingNow: approvals.filter((a) => a.status === "pending").length,
    todayByTech,
    cost,
    costMeasured: measured.length,
    value: valueSide(settings.economics, cost.totalInr),
  };
}
