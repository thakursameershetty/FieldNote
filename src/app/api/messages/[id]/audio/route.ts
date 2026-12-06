import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";

/** The recorded voice of one walkie-talkie message. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/messages/[id]/audio">) {
  const { id } = await ctx.params;
  const store = await getStore();
  const a = await store.get<{ data: string; mime: string }>("messageAudio", id);
  if (!a) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(a.data, "base64"), {
    headers: { "content-type": a.mime, "cache-control": "private, max-age=86400" },
  });
}
