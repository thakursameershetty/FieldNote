import type { NextRequest } from "next/server";
import { z } from "zod";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import { combinedView, toolboxView } from "@/lib/toolbox";
import { newPart, newToolbox, restock, setPrice, transfer } from "@/lib/toolbox-admin";
import type { Technician } from "@/lib/types";

/**
 * ?tech=ravi → that technician's toolbox (the phone, same access as their job list).
 * ?id=toolbox-3 → one toolbox; otherwise every toolbox at ?team= (default all), combined
 * and one by one. Both need the supervisor PIN.
 */
export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams;
    const tech = q.get("tech");
    if (tech) {
      const store = await getStore();
      const t = await store.get<Technician>("technicians", tech);
      const v = t ? await toolboxView(t.toolboxId) : null;
      return v ? json(v) : json({ ok: false, error: "No toolbox" }, 404);
    }
    if (!checkPin(req)) return json({ ok: false, error: "Supervisor PIN needed" }, 401);
    const id = q.get("id");
    if (id) {
      const v = await toolboxView(id);
      return v ? json(v) : json({ ok: false, error: "No toolbox" }, 404);
    }
    return json(await combinedView(q.get("team")?.slice(0, 40) || "all"));
  } catch (e) {
    return errorResponse(e);
  }
}

const Items = z.array(z.object({ sku: z.string().min(1).max(40), qty: z.number().int().min(0).max(500) })).min(1).max(50);
const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("restock"), toolboxId: z.string().min(1), items: Items }),
  z.object({ action: z.literal("move"), from: z.string().min(1), to: z.string().min(1), items: Items }),
  z.object({
    action: z.literal("new_part"),
    name: z.string().trim().min(2).max(60),
    short: z.string().trim().min(2).max(30),
    priceInr: z.number().min(1).max(500000),
    appliance: z.enum(["ac", "refrigerator", "washing_machine"]),
    aliases: z.array(z.string().max(40)).max(12).default([]),
    stock: z.record(z.string(), z.number().int().min(0).max(500)).optional(),
  }),
  z.object({ action: z.literal("set_price"), sku: z.string().min(1), priceInr: z.number().min(1).max(500000) }),
  z.object({ action: z.literal("new_toolbox"), location: z.string().trim().min(1).max(40), starter: z.boolean(), people: z.array(z.string()).max(20).default([]) }),
]);

/** Supervisor only: restock, move between toolboxes, new part, price change, new toolbox. */
export async function POST(req: NextRequest) {
  try {
    if (!checkPin(req)) return json({ ok: false, error: "Supervisor PIN needed" }, 401);
    const a = Action.parse(await req.json());
    switch (a.action) {
      case "restock":
        return json({ ok: true, ...(await restock(a.toolboxId, a.items)) });
      case "move":
        return json({ ok: true, ...(await transfer(a.from, a.to, a.items)) });
      case "new_part":
        return json({ ok: true, part: await newPart(a) });
      case "set_price":
        await setPrice(a.sku, a.priceInr);
        return json({ ok: true });
      case "new_toolbox":
        return json({ ok: true, toolbox: await newToolbox(a) });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
