import type { NextRequest } from "next/server";
import { z } from "zod";
import { loadSettings } from "@/lib/closeout";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import { ToolError } from "@/lib/closeout";
import { LANG_CODES, setSupervisorProfile, supervisorLanguage, supervisorProfile } from "@/lib/team-lang";

export async function GET() {
  try {
    const store = await getStore();
    const me = await supervisorProfile(store);
    return json({ ...(await loadSettings(store)), supervisorLanguage: me.language, supervisor: { name: me.name, phone: me.phone } });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({
  economics: z.record(z.string(), z.number().min(0)).optional(),
  supervisorLanguage: z.enum(LANG_CODES).optional(),
  supervisorName: z.string().trim().max(40).optional(),
  supervisorPhone: z.string().trim().max(20).optional(),
});

/** Edit economics assumptions (exchange rate, rates, subscription), or the supervisor's own details. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const { economics, supervisorLanguage: language, supervisorName: name, supervisorPhone: phone } = Body.parse(await req.json());
    const store = await getStore();
    if (name !== undefined && !name) throw new ToolError("Name is needed");
    const digits = (phone ?? "").replace(/\D/g, "");
    if (phone && (digits.length < 10 || digits.length > 13)) throw new ToolError("Phone number should have 10 digits");
    if (language || name !== undefined || phone !== undefined) {
      const me = await setSupervisorProfile(store, { language, name, phone });
      if (!economics) return json({ ok: true, supervisorLanguage: me.language, supervisor: { name: me.name, phone: me.phone } });
    }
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
