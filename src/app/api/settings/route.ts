import type { NextRequest } from "next/server";
import { z } from "zod";
import { loadSettings } from "@/lib/closeout";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import { LANG_CODES, supervisorLanguage } from "@/lib/team-lang";

export async function GET() {
  try {
    const store = await getStore();
    return json({ ...(await loadSettings(store)), supervisorLanguage: await supervisorLanguage(store) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ economics: z.record(z.string(), z.number().min(0)).optional(), supervisorLanguage: z.enum(LANG_CODES).optional() });

/** Edit economics assumptions (exchange rate, rates, subscription), or the supervisor's language. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const { economics, supervisorLanguage: language } = Body.parse(await req.json());
    const store = await getStore();
    if (language) await store.set("settings", "supervisor", { language });
    if (!economics) return json({ ok: true, supervisorLanguage: await supervisorLanguage(store) });
    const cur = await loadSettings(store);
    const next = { ...cur.economics };
    for (const [k, v] of Object.entries(economics)) if (k in next) (next as Record<string, number>)[k] = v;
    await store.set("settings", "economics", next as never);
    return json({ ok: true, economics: next });
  } catch (e) {
    return errorResponse(e);
  }
}
