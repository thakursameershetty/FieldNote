import type { NextRequest } from "next/server";
import { ToolError } from "@/lib/closeout";
import { errorResponse, json } from "@/lib/http";
import { createMediaMessage, MAX_ITEMS, MAX_PHOTO_BYTES, MAX_TOTAL_BYTES, MAX_VIDEO_BYTES, type NewMediaItem } from "@/lib/media-messages";

/**
 * Photos and videos from a technician to the supervisor (multipart): technicianId, jobId,
 * idempotencyKey, caption, and per item `file`, `meta` (JSON: kind, width, height,
 * durationSec) and an optional `poster` (a still for a video; an empty blob when none).
 */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const technicianId = String(form.get("technicianId") ?? "");
    const jobId = String(form.get("jobId") ?? "") || undefined;
    const idempotencyKey = String(form.get("idempotencyKey") ?? "");
    const caption = String(form.get("caption") ?? "");
    const files = form.getAll("file");
    const metas = form.getAll("meta");
    const posters = form.getAll("poster");
    if (!technicianId || !idempotencyKey) throw new ToolError("technicianId and idempotencyKey are required");
    if (!files.length) throw new ToolError("Add a photo or video");
    if (files.length > MAX_ITEMS) throw new ToolError(`Up to ${MAX_ITEMS} at a time`);

    let total = 0;
    const items: NewMediaItem[] = [];
    for (const [i, f] of files.entries()) {
      if (!(f instanceof Blob)) throw new ToolError("Bad file");
      const mime = (f.type || "application/octet-stream").split(";")[0];
      const kind = mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "photo" : null;
      if (!kind) throw new ToolError("Only photos and videos");
      if (f.size > (kind === "video" ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES)) {
        throw new ToolError(kind === "video" ? "A video is too big (15 MB max). Keep each one under about 10 seconds." : "A photo is too big");
      }
      total += f.size;
      if (total > MAX_TOTAL_BYTES) throw new ToolError("Too much at once. Send fewer videos.");
      let meta: { width?: number; height?: number; durationSec?: number } = {};
      try {
        meta = JSON.parse(String(metas[i] ?? "{}"));
      } catch {
        // Size and length are only for display.
      }
      const p = posters[i];
      items.push({
        kind,
        mime,
        data: Buffer.from(await f.arrayBuffer()),
        width: Number(meta.width) || undefined,
        height: Number(meta.height) || undefined,
        durationSec: Number(meta.durationSec) || undefined,
        poster: p instanceof Blob && p.size > 0 && p.size < 1_000_000 ? Buffer.from(await p.arrayBuffer()) : undefined,
      });
    }
    const message = await createMediaMessage({ idempotencyKey, technicianId, jobId, caption, items });
    return json({ ok: true, message });
  } catch (e) {
    return errorResponse(e);
  }
}
