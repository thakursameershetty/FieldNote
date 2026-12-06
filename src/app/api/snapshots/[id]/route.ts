import type { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";

/**
 * A camera frame FieldNote kept with a finding. The id is random and unguessable, so an
 * <img> on the supervisor's screen can load it without the PIN header.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/snapshots/[id]">) {
  try {
    const { id } = await ctx.params;
    const store = await getStore();
    const snap = await store.get<{ data: string; mime: string }>("snapshots", id);
    if (!snap) return json({ ok: false, error: "Not found" }, 404);
    return new Response(Buffer.from(snap.data, "base64"), {
      headers: { "content-type": snap.mime, "cache-control": "private, max-age=86400, immutable" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
