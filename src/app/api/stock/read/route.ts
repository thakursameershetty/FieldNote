import type { NextRequest } from "next/server";
import { readBill } from "@/lib/bill-reader";
import { ToolError } from "@/lib/closeout";
import { checkPin, errorResponse, json } from "@/lib/http";

const MAX_FILES = 6;
const MAX_BYTES = 8_000_000;
const TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/** Supplier bills (photos/PDFs), a spoken list, or text → stock lines to check. Nothing is stored. */
export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof Blob);
    if (files.length > MAX_FILES) throw new ToolError(`Up to ${MAX_FILES} files at a time`);
    let total = 0;
    const docs = [];
    for (const f of files) {
      const mime = (f.type || "").split(";")[0];
      if (!TYPES.test(mime)) throw new ToolError(`${f.name || "A file"} isn't a photo or PDF`);
      total += f.size;
      if (total > MAX_BYTES * 2 || f.size > MAX_BYTES) throw new ToolError("Files are too big (8 MB each)");
      docs.push({ mime, data: Buffer.from(await f.arrayBuffer()) });
    }
    const a = form.get("audio");
    const audio = a instanceof Blob && a.size ? { mime: (a.type || "audio/wav").split(";")[0], data: Buffer.from(await a.arrayBuffer()) } : undefined;
    if (audio && audio.data.length > 2_200_000) throw new ToolError("Too long (two minutes max)");
    const text = String(form.get("text") ?? "").slice(0, 4000);
    return json({ ok: true, draft: await readBill({ files: docs, audio, text }) });
  } catch (e) {
    return errorResponse(e);
  }
}
