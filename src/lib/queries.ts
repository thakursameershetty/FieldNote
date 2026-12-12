import { helpHistory } from "./help";
import { supervisorProfile } from "./team-lang";
import { loadSettings } from "./closeout";
import { crewOf, onJob } from "./crew";
import { jobCost } from "./economics";
import { getStore } from "./store";
import type { Approval, CatalogueItem, Customer, Invoice, Job, Technician, Toolbox } from "./types";
import { listJobs } from "./jobs-list";

const statusOrder: Record<string, number> = {
  in_progress: 0,
  awaiting_approval: 1,
  assigned: 2,
  ready_to_close: 3,
  closed: 4,
};

export async function todayView(technicianId = "ravi") {
  const store = await getStore();
  // Someone removed or never added: fall back to the first person on the team rather than a blank screen.
  const tech = (await store.get<Technician>("technicians", technicianId)) ?? (await store.list<Technician>("technicians")).sort((a, b) => a.name.localeCompare(b.name))[0];
  if (!tech) throw new Error("Technician not found");
  technicianId = tech.id;
  const [toolbox, jobs, customers, settings, team] = await Promise.all([
    store.get<Toolbox>("toolboxes", tech.toolboxId),
    listJobs(store),
    store.list<Customer>("customers"),
    loadSettings(store),
    store.list<Technician>("technicians"),
  ]);
  const byId = new Map(customers.map((c) => [c.id, c]));
  const nameOf = new Map(team.map((t) => [t.id, t.name]));
  return {
    technician: tech,
    supervisor: await supervisorProfile(store).then((p) => ({ name: p.name, phone: p.phone })),
    help: await helpHistory(technicianId),
    team: team.map((t) => ({ id: t.id, name: t.name, team: t.team, languages: t.languages })).sort((a, b) => a.name.localeCompare(b.name)),
    toolbox,
    business: settings.business,
    backend: store.kind,
    jobs: jobs
      .filter((j) => onJob(j, technicianId))
      .map((j) => ({
        ...j,
        transcript: undefined,
        customer: byId.get(j.customerId) ?? null,
        /** Lead (bills it) or helping someone else. */
        role: (j.technicianId === technicianId ? "lead" : "helper") as "lead" | "helper",
        /** Everyone else on it, lead first. */
        withNames: crewOf(j).filter((id) => id !== technicianId).map((id) => nameOf.get(id) ?? id),
      }))
      .sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) || a.number - b.number),
  };
}

export async function jobView(jobId: string) {
  const store = await getStore();
  const job = await store.get<Job>("jobs", jobId);
  if (!job) return null;
  const [customer, tech, settings, catalogue] = await Promise.all([
    store.get<Customer>("customers", job.customerId),
    store.get<Technician>("technicians", job.technicianId),
    loadSettings(store),
    store.list<CatalogueItem>("catalogue"),
  ]);
  const [toolbox, invoice, approval] = await Promise.all([
    tech ? store.get<Toolbox>("toolboxes", tech.toolboxId) : null,
    job.invoiceId ? store.get<Invoice>("invoices", job.invoiceId) : null,
    job.draft?.approvalId ? store.get<Approval>("approvals", job.draft.approvalId) : null,
  ]);
  const cost = job.metrics ? jobCost(job.metrics, settings.economics) : null;
  const crew = (await Promise.all(crewOf(job).map((id) => store.get<Technician>("technicians", id))))
    .filter((t): t is Technician => !!t)
    .map((t) => ({ id: t.id, name: t.name, languages: t.languages }));
  const sup = await supervisorProfile(store);
  return { job, customer, technician: tech, crew, toolbox, invoice, approval, cost, catalogue, guardrails: settings.guardrails, session: settings.session, approvalRules: settings.approvals, supervisor: { name: sup.name, phone: sup.phone } };
}

export type TodayView = Awaited<ReturnType<typeof todayView>>;
export type JobView = NonNullable<Awaited<ReturnType<typeof jobView>>>;
