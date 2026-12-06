import type { NextRequest } from "next/server";
import { z } from "zod";
import { translateSummary } from "@/lib/approval-summary";
import { checkPin, errorResponse, json } from "@/lib/http";
import { LANG_CODES } from "@/lib/team-lang";

const Body = z.object({ lang: z.enum(LANG_CODES) });

/** The call brief in the supervisor's language, translated once and saved on the request. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/approvals/[id]/summary">) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const { id } = await ctx.params;
    const { lang } = Body.parse(await req.json());
    const text = await translateSummary(id, lang);
    if (!text) return json({ ok: false, error: "No summary to translate" }, 404);
    return json({ ok: true, summaryLocal: text, summaryLang: lang });
  } catch (e) {
    return errorResponse(e);
  }
}
