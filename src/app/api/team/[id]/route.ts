import type { NextRequest } from "next/server";
import { z } from "zod";
import { updateTechnician } from "@/lib/dispatch";
import { checkPin, errorResponse, json } from "@/lib/http";
import { LANG_CODES } from "@/lib/team-lang";

const Edit = z.object({
  name: z.string().max(40).optional(),
  phone: z.string().max(20).optional(),
  languages: z.array(z.enum(LANG_CODES)).max(LANG_CODES.length).optional(),
  team: z.string().max(40).optional(),
  toolboxId: z.string().max(40).optional(),
});

/**
 * Edit a technician. The supervisor (PIN) can change anything; the technician's own phone
 * can change their name, number and languages, not where they work or what they carry.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/team/[id]">) {
  try {
    const { id } = await ctx.params;
    const body = Edit.parse(await req.json());
    const own = { name: body.name, phone: body.phone, languages: body.languages };
    const technician = await updateTechnician(id, checkPin(req) ? body : own);
    return json({ ok: true, technician });
  } catch (e) {
    return errorResponse(e);
  }
}
