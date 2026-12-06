import type { NextRequest } from "next/server";
import { getBlob } from "@/lib/blobs";

/** The recorded voice of one walkie-talkie message. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/messages/[id]/audio">) {
  const { id } = await ctx.params;
  const a = await getBlob("messageAudio", id);
  if (!a) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(a.data), {
    headers: { "content-type": a.mime, "cache-control": "private, max-age=86400" },
  });
}
