import type { NextRequest } from "next/server";
import { checkPin, errorResponse, json } from "@/lib/http";
import { spaceSummary } from "@/lib/space-summary";

/** "Latest in the space": a short paragraph on the team right now, in the supervisor's language. */
export async function GET(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const location = req.nextUrl.searchParams.get("team")?.slice(0, 40) || "all";
    return json({ ok: true, ...(await spaceSummary(location)) });
  } catch (e) {
    return errorResponse(e);
  }
}
