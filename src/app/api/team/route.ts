import type { NextRequest } from "next/server";
import { z } from "zod";
import { onJob } from "@/lib/crew";
import { addTechnician } from "@/lib/dispatch";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import { LANG_CODES } from "@/lib/team-lang";
import type { Approval, Customer, Technician, Toolbox } from "@/lib/types";
import { listJobs } from "@/lib/jobs-list";

const ORDER: Record<string, number> = { awaiting_approval: 0, in_progress: 1, assigned: 2, ready_to_close: 3, closed: 4 };

/** Supervisor's team board: every technician with the job they are on now. */
export async function GET(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const store = await getStore();
    const [techs, jobs, toolboxes, customers, approvals] = await Promise.all([
      store.list<Technician>("technicians"),
      listJobs(store),
      store.list<Toolbox>("toolboxes"),
      store.list<Customer>("customers"),
      store.list<Approval>("approvals"),
    ]);
    const team = techs.map((t) => {
      const mine = jobs.filter((j) => onJob(j, t.id)).sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || a.number - b.number);
      const now = mine.find((j) => j.status !== "closed" && j.status !== "ready_to_close") ?? null;
      const customer = now ? customers.find((c) => c.id === now.customerId) : undefined;
      return {
        id: t.id,
        name: t.name,
        team: t.team,
        languages: t.languages,
        phone: t.phone ?? "",
        toolboxId: t.toolboxId,
        toolbox: toolboxes.find((v) => v.id === t.toolboxId)?.name ?? null,
        jobsLeft: mine.filter((j) => j.status !== "closed" && j.status !== "ready_to_close").length,
        jobsDone: mine.filter((j) => j.status === "closed" || j.status === "ready_to_close").length,
        job: now
          ? {
              id: now.id,
              number: now.number,
              appliance: now.appliance.label,
              area: now.area,
              status: now.status,
              complaint: now.complaint ?? null,
              customer: customer?.name ?? null,
              readback: now.draft?.readback ?? null,
              pendingApprovalId: approvals.find((a) => a.jobId === now.id && a.status === "pending")?.id ?? null,
              notes: (now.notes ?? []).slice(-4),
            }
          : null,
      };
    });
    return json({
      team,
      // Locations: wherever someone works, busiest first.
      locations: [...new Set(techs.map((t) => t.team))]
        .map((name) => ({ name, people: techs.filter((t) => t.team === name).length }))
        .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
      // Toolboxes people carry (store rooms aren't handed to anyone).
      toolboxes: toolboxes
        .filter((v) => v.kind !== "store")
        .map((v) => {
          const crew = techs.filter((t) => t.toolboxId === v.id);
          return { id: v.id, name: v.name, area: crew[0]?.team ?? v.area, crew: crew.map((t) => t.name) };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

const NewPerson = z.object({
  name: z.string().min(1).max(40),
  languages: z.array(z.enum(LANG_CODES)).max(LANG_CODES.length).default([]),
  toolboxId: z.string().max(40).optional(),
  phone: z.string().max(20).optional(),
  team: z.string().trim().min(1).max(40).optional(),
});

/** Add a technician to the team. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    return json({ ok: true, ...(await addTechnician(NewPerson.parse(await req.json()))) });
  } catch (e) {
    return errorResponse(e);
  }
}
