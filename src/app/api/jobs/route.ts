import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/http";
import { todayView } from "@/lib/queries";

/** The technician's Today list. ?tech= says who is using the phone (default Ravi). */
export async function GET(req: NextRequest) {
  try {
    return json(await todayView(req.nextUrl.searchParams.get("tech") ?? undefined));
  } catch (e) {
    return errorResponse(e);
  }
}
