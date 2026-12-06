import type { NextRequest } from "next/server";
import { ToolError } from "@/lib/closeout";
import { parseSpokenJobs } from "@/lib/dispatch";
import { checkPin, errorResponse, json } from "@/lib/http";

/** The supervisor says the job; this returns a draft per job. Nothing is created here. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob)) throw new ToolError("audio is required");
    if (audio.size > 1_100_000) throw new ToolError("Too long (one minute max)");
    const parsed = await parseSpokenJobs(Buffer.from(await audio.arrayBuffer()), (audio.type || "audio/wav").split(";")[0]);
    return json({ ok: true, ...parsed });
  } catch (e) {
    return errorResponse(e);
  }
}
