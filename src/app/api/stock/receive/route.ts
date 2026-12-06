import type { NextRequest } from "next/server";
import { z } from "zod";
import { checkPin, errorResponse, json } from "@/lib/http";
import { receiveStock } from "@/lib/toolbox-admin";

const Body = z.object({
  destination: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("place"), id: z.string().min(1) }),
    z.object({ kind: z.literal("new_toolbox"), location: z.string().trim().min(1).max(40), people: z.array(z.string()).max(20).default([]) }),
  ]),
  lines: z
    .array(
      z.object({
        sku: z.string().max(40).optional(),
        newPart: z
          .object({
            name: z.string().trim().min(2).max(60),
            short: z.string().trim().min(2).max(30),
            priceInr: z.number().min(1).max(500000),
            appliance: z.enum(["ac", "refrigerator", "washing_machine"]),
            aliases: z.array(z.string().max(40)).max(12).default([]),
          })
          .optional(),
        qty: z.number().int().min(1).max(1000),
        costInr: z.number().min(0).max(500000).optional(),
      }),
    )
    .min(1)
    .max(60),
  bill: z.object({
    supplier: z.string().max(80).optional(),
    billNo: z.string().max(40).optional(),
    date: z.string().max(20).optional(),
    source: z.enum(["photo", "voice", "text", "manual"]),
  }),
});

/** The checked bill goes in: new parts added, stock into one place, bill kept. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    return json({ ok: true, ...(await receiveStock(Body.parse(await req.json()))) });
  } catch (e) {
    return errorResponse(e);
  }
}
