import type { NextRequest } from "next/server";
import { z } from "zod";
import { addToBill, billHistory } from "@/lib/addon";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { CatalogueItem, Job, Technician, Toolbox } from "@/lib/types";

/** The job's bill history, and the parts that fit it (with what's in the technician's toolbox). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/jobs/[id]/bill">) {
  try {
    const { id } = await ctx.params;
    const store = await getStore();
    const job = await store.get<Job>("jobs", id);
    if (!job) return json({ ok: false, error: "Job not found" }, 404);
    const [bills, catalogue, tech] = await Promise.all([billHistory(id), store.list<CatalogueItem>("catalogue"), store.get<Technician>("technicians", job.technicianId)]);
    const toolbox = tech ? await store.get<Toolbox>("toolboxes", tech.toolboxId) : null;
    const parts = catalogue
      .filter((c) => c.applianceTypes.includes(job.appliance.type))
      .map((c) => ({ sku: c.sku, name: c.name, short: c.short, priceInr: c.unitPriceInr, inToolbox: toolbox?.stock[c.sku] ?? 0 }));
    return json({ ok: true, bills, parts });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({
  items: z
    .array(z.object({ sku: z.string().optional(), label: z.string().max(80).optional(), qty: z.number().int().min(1).max(20), priceInr: z.number().min(0).max(200000).optional() }))
    .min(1)
    .max(10),
  by: z.string().max(60).optional(),
});

/** Add work or parts to a billed job: makes the next version of its bill. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/jobs/[id]/bill">) {
  try {
    const { id } = await ctx.params;
    const body = Body.parse(await req.json());
    const by = checkPin(req) ? "supervisor" : (body.by ?? "technician");
    return json(await addToBill(id, body.items, by));
  } catch (e) {
    return errorResponse(e);
  }
}
