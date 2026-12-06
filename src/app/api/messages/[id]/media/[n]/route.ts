import type { NextRequest } from "next/server";
import { getMedia } from "@/lib/media-messages";

/**
 * One photo or video of a media message (?poster=1 for a video's still). Answers byte
 * ranges, which phones need to play and seek video.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/messages/[id]/media/[n]">) {
  const { id, n } = await ctx.params;
  const m = await getMedia(id, Number(n), req.nextUrl.searchParams.get("poster") === "1");
  if (!m) return new Response("Not found", { status: 404 });
  const size = m.data.length;
  // iPhone videos come as .mov; it's the same container as MP4, and browsers play it as that.
  const type = m.mime === "video/quicktime" ? "video/mp4" : m.mime;
  const base = { "content-type": type, "accept-ranges": "bytes", "cache-control": "private, max-age=86400" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!range) return new Response(new Uint8Array(m.data), { headers: { ...base, "content-length": String(size) } });
  let start = range[1] ? Number(range[1]) : size - Number(range[2]);
  let end = range[1] && range[2] ? Number(range[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  return new Response(new Uint8Array(m.data.subarray(start, end + 1)), {
    status: 206,
    headers: { ...base, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${size}` },
  });
}
