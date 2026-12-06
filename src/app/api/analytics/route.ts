import type { NextRequest } from "next/server";
import { analytics } from "@/lib/analytics";
import { checkPin, errorResponse, json } from "@/lib/http";

/** Supervisor analytics: today measured, earlier days flagged as sample history. */
export async function GET(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const location = req.nextUrl.searchParams.get("team")?.slice(0, 40) || "all";
    return json({ ok: true, ...(await analytics(new Date(), location)) });
  } catch (e) {
    return errorResponse(e);
  }
}
