import { ThinkingLevel } from "@google/genai";
import { ToolError } from "./closeout";
import { generateWithFallback } from "./gemini";
import { fastModel, noteModel } from "./live-config";
import { getStore } from "./store";
import { crewOf, onJob } from "./crew";
import type { ApplianceType, CatalogueItem, Customer, Invoice, Job, Technician, Toolbox } from "./types";
import { logLine, newId, nowIso } from "./util";
import { listJobs } from "./jobs-list";

const OPEN = new Set(["assigned", "in_progress", "awaiting_approval"]);

export const APPLIANCE_LABEL: Record<ApplianceType, string> = {
  ac: "Split AC",
  refrigerator: "Refrigerator",
  washing_machine: "Washing machine",
};

export interface NewJob {
  customerName: string;
  area: string;
  applianceType: ApplianceType;
  brand?: string;
  model?: string;
  complaint: string;
  technicianId: string;
  /** Helpers going with the lead. */
  crew?: string[];
}

/** Helpers that exist and aren't the lead, in order, without repeats. */
function cleanCrew(lead: string, crew: string[] | undefined, techs: Technician[]) {
  const ids = new Set(techs.map((t) => t.id));
  return [...new Set((crew ?? []).filter((id) => id !== lead && ids.has(id)))].slice(0, 5);
}

/** Every job, every technician: what the supervisor dispatches from. */
export async function dispatchBoard() {
  const store = await getStore();
  const [jobs, techs, customers, invoices] = await Promise.all([
    listJobs(store),
    store.list<Technician>("technicians"),
    store.list<Customer>("customers"),
    store.list<Invoice>("invoices"),
  ]);
  const cust = new Map(customers.map((c) => [c.id, c]));
  const byTime = [...invoices].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // The job's current bill is the one it points at; the rest are its history.
  const invOf = new Map(byTime.map((i) => [i.jobId, i]));
  const billView = (i: Invoice, k: number) => ({
    token: i.publicToken,
    totalInr: i.totalInr,
    items: i.lineItems.map((li) => (li.qty > 1 ? `${li.qty} × ${li.label}` : li.label)),
    discountInr: i.discountInr,
    sent: i.status === "sent",
    customerName: i.customerName,
    version: i.version ?? k + 1,
    added: i.added ?? [],
    replaced: Boolean(i.supersededBy),
    at: i.createdAt,
  });
  return {
    technicians: techs
      .map((t) => ({ id: t.id, name: t.name, team: t.team, languages: t.languages, openJobs: jobs.filter((j) => onJob(j, t.id) && OPEN.has(j.status)).length }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    jobs: jobs
      .map((j) => ({
        id: j.id,
        number: j.number,
        technicianId: j.technicianId,
        crew: j.crew ?? [],
        appliance: j.appliance,
        area: j.area,
        status: j.status,
        complaint: j.complaint,
        createdAt: j.createdAt,
        startedAt: j.startedAt,
        billedAt: j.committedAt ?? j.closedAt,
        totalInr: invOf.get(j.id)?.totalInr ?? j.draft?.totalInr,
        // The bill, for the chat's bill card (open as PDF, share with the customer).
        invoice: invOf.get(j.id) ? billView(invOf.get(j.id)!, byTime.filter((i) => i.jobId === j.id).length - 1) : undefined,
        invoices: byTime.filter((i) => i.jobId === j.id).map(billView),
        // The task track from camera help (pictures load separately by id).
        findings: j.findings ?? [],
        customer: cust.get(j.customerId) ? { name: cust.get(j.customerId)!.name, isRepeat: cust.get(j.customerId)!.isRepeat } : null,
      }))
      .sort((a, b) => b.number - a.number),
  };
}

/** Create a job and give it to a technician. It shows on their Today screen at the next refresh. */
export async function createJob(input: NewJob) {
  const store = await getStore();
  const tech = await store.get<Technician>("technicians", input.technicianId);
  if (!tech) throw new ToolError("Technician not found");
  const name = input.customerName.trim();
  if (!name) throw new ToolError("Customer name is needed");
  if (!input.complaint.trim()) throw new ToolError("Say what the problem is");

  // Known customer (same name, any case): reuse, and they count as a repeat customer.
  const customers = await store.list<Customer>("customers");
  let customer = customers.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (customer) {
    if (!customer.isRepeat) await store.update("customers", customer.id, { isRepeat: true });
  } else {
    customer = { id: newId("c"), name, phoneMasked: "+91 9xxxx xxxxx", area: input.area.trim() || tech.team, isRepeat: false };
    await store.set("customers", customer.id, customer as never);
  }

  const jobs = await listJobs(store);
  const number = Math.max(2000, ...jobs.map((j) => j.number)) + 1;
  const at = nowIso();
  const job: Job = {
    id: String(number),
    number,
    customerId: customer.id,
    technicianId: tech.id,
    ...(input.crew?.length ? { crew: cleanCrew(tech.id, input.crew, await store.list<Technician>("technicians")) } : {}),
    appliance: {
      type: input.applianceType,
      label: APPLIANCE_LABEL[input.applianceType],
      ...(input.brand?.trim() ? { brand: input.brand.trim() } : {}),
      ...(input.model?.trim() ? { model: input.model.trim() } : {}),
    },
    area: input.area.trim() || customer.area,
    status: "assigned",
    complaint: input.complaint.trim(),
    transcript: [],
    createdAt: at,
  };
  await store.set("jobs", job.id, job as never);
  await store.set("events", newId("ev"), { jobId: job.id, action: "job_assigned", payload: { technicianId: tech.id, crew: job.crew ?? [], by: "supervisor" }, transcriptExcerpt: "", at });
  logLine("job_created", { jobId: job.id, technicianId: tech.id, crew: job.crew?.length ?? 0 });
  return job;
}

/**
 * Change who works a job. The lead (who bills) can change only before work starts;
 * helpers can be sent or called back any time the job is open ("Imran, go help Ravi").
 */
export async function updateCrew(jobId: string, change: { technicianId?: string; crew?: string[] }) {
  const store = await getStore();
  const job = await store.get<Job>("jobs", jobId);
  if (!job) throw new ToolError("Job not found");
  const techs = await store.list<Technician>("technicians");
  const lead = change.technicianId ?? job.technicianId;
  if (lead !== job.technicianId) {
    if (job.status !== "assigned") throw new ToolError("Work has started on this job; the lead can't change now. Add a helper instead.");
    if (!techs.some((t) => t.id === lead)) throw new ToolError("Technician not found");
  }
  if (change.crew && !OPEN.has(job.status)) throw new ToolError("This job is finished");
  // The old lead stays on as a helper only if they were asked for in the crew.
  const crew = cleanCrew(lead, change.crew ?? job.crew, techs);
  await store.update("jobs", job.id, { technicianId: lead, crew });
  const before = crewOf(job);
  const after = [lead, ...crew];
  await store.set("events", newId("ev"), {
    jobId,
    action: lead !== job.technicianId ? "job_reassigned" : "crew_changed",
    payload: { from: job.technicianId, to: lead, added: after.filter((id) => !before.includes(id)), removed: before.filter((id) => !after.includes(id)) },
    transcriptExcerpt: "",
    at: nowIso(),
  });
  return { ...job, technicianId: lead, crew };
}

/**
 * Add someone to the team. They get their own toolbox of parts (or share one), show up everywhere the
 * supervisor looks, and sign in on their phone with /?tech=<id>.
 */
/** A new toolbox with a starter kit: two of every part, one of the expensive boards. */
async function starterToolbox(store: Awaited<ReturnType<typeof getStore>>, toolboxes: Toolbox[], catalogue: CatalogueItem[], area: string) {
  const num = Math.max(0, ...toolboxes.map((v) => Number(v.id.replace(/\D/g, "")) || 0)) + 1;
  const toolbox: Toolbox = {
    id: `toolbox-${num}`,
    name: `Toolbox ${num}`,
    area,
    stock: Object.fromEntries(catalogue.map((c) => [c.sku, c.unitPriceInr > 2000 ? 1 : 2])),
    updatedAt: nowIso(),
  };
  await store.set("toolboxes", toolbox.id, toolbox as never);
  return toolbox;
}

/** A typed phone number: kept as typed, plus the masked form shown around the app. */
function phoneFields(raw?: string) {
  const phone = (raw ?? "").trim().replace(/\s+/g, " ");
  const digits = phone.replace(/\D/g, "");
  if (phone && (digits.length < 10 || digits.length > 13)) throw new ToolError("Phone number should have 10 digits");
  return {
    phoneMasked: digits.length >= 10 ? `+91 ${digits.slice(-10, -8)}xxx xx${digits.slice(-3)}` : "+91 9xxxx xxxxx",
    ...(phone ? { phone } : {}),
  };
}

export interface TechnicianEdit {
  name?: string;
  phone?: string;
  languages?: string[];
  team?: string;
  /** An existing toolbox, or "new" for their own. */
  toolboxId?: string;
}

/** Change a technician's details. Only the fields given change. */
export async function updateTechnician(id: string, input: TechnicianEdit) {
  const store = await getStore();
  const tech = await store.get<Technician>("technicians", id);
  if (!tech) throw new ToolError("Technician not found");
  const patch: Partial<Technician> = {};

  if (input.name !== undefined) {
    const name = input.name.trim().replace(/\s+/g, " ");
    if (!name) throw new ToolError("Name is needed");
    const techs = await store.list<Technician>("technicians");
    if (techs.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) throw new ToolError(`${name} is already on the team`);
    patch.name = name;
  }
  if (input.phone !== undefined) {
    const f = phoneFields(input.phone);
    patch.phoneMasked = f.phoneMasked;
    patch.phone = f.phone ?? "";
  }
  if (input.languages !== undefined) {
    if (!input.languages.length) throw new ToolError("Pick at least one language");
    patch.languages = [...new Set(input.languages)];
  }
  if (input.team !== undefined) {
    const team = input.team.trim().replace(/\s+/g, " ");
    if (!team) throw new ToolError("Location is needed");
    patch.team = team;
  }
  if (input.toolboxId !== undefined && input.toolboxId !== tech.toolboxId) {
    const [toolboxes, catalogue] = await Promise.all([store.list<Toolbox>("toolboxes"), store.list<CatalogueItem>("catalogue")]);
    if (input.toolboxId === "new") {
      patch.toolboxId = (await starterToolbox(store, toolboxes, catalogue, patch.team ?? tech.team)).id;
    } else {
      const box = toolboxes.find((v) => v.id === input.toolboxId);
      if (!box || box.kind === "store") throw new ToolError("Toolbox not found");
      patch.toolboxId = box.id;
    }
  }

  if (Object.keys(patch).length) await store.update("technicians", id, patch as never);
  logLine("technician_updated", { technicianId: id, fields: Object.keys(patch) });
  return { ...tech, ...patch } as Technician;
}

export async function addTechnician(input: { name: string; languages: string[]; toolboxId?: string; phone?: string; team?: string }) {
  const store = await getStore();
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) throw new ToolError("Name is needed");
  const [techs, toolboxes, catalogue] = await Promise.all([store.list<Technician>("technicians"), store.list<Toolbox>("toolboxes"), store.list<CatalogueItem>("catalogue")]);
  if (techs.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new ToolError(`${name} is already on the team`);

  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "tech";
  let id = base;
  for (let n = 2; techs.some((t) => t.id === id); n++) id = `${base}-${n}`;

  let toolbox = input.toolboxId ? toolboxes.find((v) => v.id === input.toolboxId) : undefined;
  if (input.toolboxId && (!toolbox || toolbox.kind === "store")) throw new ToolError("Toolbox not found");
  // Their location (team): as given, else the shared toolbox's, else where most of the team is.
  const team = input.team?.trim().replace(/\s+/g, " ") || toolbox?.area || techs[0]?.team || "Main";
  if (!toolbox) toolbox = await starterToolbox(store, toolboxes, catalogue, team);

  const tech: Technician = {
    id,
    name,
    ...phoneFields(input.phone),
    toolboxId: toolbox.id,
    team,
    languages: input.languages.length ? input.languages : ["te", "hi", "en"],
    createdAt: nowIso(),
  };
  await store.set("technicians", id, tech as never);
  await store.set("events", newId("ev"), { action: "technician_added", payload: { technicianId: id, toolboxId: toolbox.id }, transcriptExcerpt: "", at: nowIso() });
  logLine("technician_added", { technicianId: id });
  return { technician: tech, toolbox };
}

const JOB_SCHEMA = {
  type: "object",
  properties: {
    customerName: { type: "string" },
    area: { type: "string" },
    applianceType: { type: "string", enum: ["ac", "refrigerator", "washing_machine", "unknown"] },
    brand: { type: "string" },
    model: { type: "string" },
    complaint: { type: "string" },
    technician: { type: "string" },
    helpers: { type: "array", items: { type: "string" } },
  },
  required: ["customerName", "area", "applianceType", "brand", "model", "complaint", "technician", "helpers"],
};
const PARSE_SCHEMA = {
  type: "object",
  properties: { transcript: { type: "string" }, jobs: { type: "array", items: JOB_SCHEMA } },
  required: ["transcript", "jobs"],
};

export interface SpokenJob {
  customerName: string;
  area: string;
  applianceType: ApplianceType | "";
  brand: string;
  model: string;
  complaint: string;
  technicianId: string;
  /** Helpers named to go with the lead. */
  crew: string[];
  /** "said": the supervisor named who goes. "auto": FieldNote picked the least busy technician. */
  assignedBy: "said" | "auto" | "";
}

/**
 * The supervisor describes one job or several, in one breath ("Lakshmi garu, fridge not cooling,
 * MVP Colony, Ravi ki ivvu. Inka Venkat gari washing machine…"). Returns a draft per job; when no
 * technician is named, the least busy one is suggested. Nothing is created until they confirm.
 */
export async function parseSpokenJobs(audio: Buffer, mime: string) {
  const store = await getStore();
  const [techs, jobs] = await Promise.all([store.list<Technician>("technicians"), listJobs(store)]);
  const res = await generateWithFallback([noteModel(), fastModel()], {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `A home-appliance service supervisor in India is describing new jobs to dispatch, in any Indian language, English or a mix. It may be one job or several.
Technicians: ${techs.map((t) => `${t.name} (${t.team})`).join(", ")}. When no one is named, prefer someone at the location of the job's area if it matches one.
Return JSON:
- transcript: everything that was said, in its own script, as plain text (no timestamps).
- jobs: one entry per separate customer visit, in the order said. Empty strings when not said; never invent.
  - customerName: as said, without "garu"/"ji"/"sir"/"madam" (e.g. "Lakshmi").
  - area: locality (e.g. "MVP Colony").
  - applianceType: ac, refrigerator (fridge), washing_machine, or unknown.
  - brand, model: if said.
  - complaint: the problem in short plain English (e.g. "Not cooling, makes a clicking noise").
  - technician: one of the names above if the supervisor said who should go (e.g. "Ravi ki ivvu", "Imran ko bhejo", "send Suresh"), else "". When two or more people go together, the first named (or the one called the lead) goes here.
  - helpers: the other names going with them on the same visit (e.g. "Ravi and Imran together", "Suresh ni help ki pampu", "Imran ko saath bhejo"), else [].
If nothing in the audio describes a job, return an empty jobs list.`,
          },
          { inlineData: { mimeType: mime, data: audio.toString("base64") } },
        ],
      },
    ],
    config: { responseMimeType: "application/json", responseJsonSchema: PARSE_SCHEMA, temperature: 0, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
  });
  const raw = JSON.parse(res.text ?? "{}") as { transcript?: string; jobs?: Record<string, string>[] };

  // Load so far, so auto-picks spread across the team, including the jobs in this batch.
  const load = new Map(techs.map((t) => [t.id, jobs.filter((j) => onJob(j, t.id) && OPEN.has(j.status)).length]));
  const drafts: SpokenJob[] = (raw.jobs ?? []).slice(0, 10).map((r) => {
    const named = techs.find((t) => r.technician && t.name.toLowerCase() === r.technician.trim().toLowerCase());
    const pick = named ?? [...techs].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.name.localeCompare(b.name))[0];
    if (pick) load.set(pick.id, (load.get(pick.id) ?? 0) + 1);
    const byName = (n: string) => techs.find((t) => t.name.toLowerCase() === n.trim().toLowerCase());
    const said = (r as unknown as { helpers?: unknown }).helpers;
    const helpers = Array.isArray(said) ? (said as unknown[]).map((n) => byName(String(n))?.id).filter((id): id is string => !!id) : [];
    const crew = pick ? cleanCrew(pick.id, helpers, techs) : [];
    for (const id of crew) load.set(id, (load.get(id) ?? 0) + 1);
    return {
      customerName: (r.customerName ?? "").trim(),
      area: (r.area ?? "").trim(),
      applianceType: (["ac", "refrigerator", "washing_machine"].includes(r.applianceType) ? r.applianceType : "") as ApplianceType | "",
      brand: (r.brand ?? "").trim(),
      model: (r.model ?? "").trim(),
      complaint: (r.complaint ?? "").trim(),
      technicianId: pick?.id ?? "",
      crew,
      assignedBy: named ? "said" : pick ? "auto" : "",
    };
  });
  logLine("jobs_parsed", { count: drafts.length });
  return { transcript: (raw.transcript ?? "").trim(), jobs: drafts };
}
