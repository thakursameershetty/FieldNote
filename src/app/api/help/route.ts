import type { NextRequest } from "next/server";
import { z } from "zod";
import { startHelp } from "@/lib/help";
import { errorResponse, json } from "@/lib/http";

const Body = z.object({ technicianId: z.string().min(1).max(60) });

/** Start camera help that isn't for one of the technician's jobs. Returns the session to open. */
export async function POST(req: NextRequest) {
  try {
    const { technicianId } = Body.parse(await req.json());
    const job = await startHelp(technicianId);
    return json({ ok: true, id: job.id });
  } catch (e) {
    return errorResponse(e);
  }
}
