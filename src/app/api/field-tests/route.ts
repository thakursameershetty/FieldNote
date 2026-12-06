import type { NextRequest } from "next/server";
import { z } from "zod";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { FieldTest } from "@/lib/types";
import { newId, nowIso } from "@/lib/util";

export async function GET() {
  try {
    const store = await getStore();
    const runs = await store.list<FieldTest>("fieldTests");
    return json({ runs: runs.sort((a, b) => a.at.localeCompare(b.at)) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({
  phrase: z.string().min(1).max(200),
  language: z.string().min(1).max(40),
  noise: z.string().min(1).max(60),
  bargeInStopped: z.boolean(),
  bargeInStopMs: z.number().min(0).max(10000).optional(),
  fieldsCorrect: z.boolean(),
  notes: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const run = Body.parse(await req.json());
    const store = await getStore();
    const row: FieldTest = { id: newId("ft"), ...run, at: nowIso() };
    await store.set("fieldTests", row.id, row as never);
    return json({ ok: true, run: row });
  } catch (e) {
    return errorResponse(e);
  }
}
