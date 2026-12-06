/** Getting phone photos and videos ready to send: smaller photos, a still and length for videos. */

export interface PreparedMedia {
  key: string;
  kind: "photo" | "video";
  blob: Blob;
  mime: string;
  width?: number;
  height?: number;
  durationSec?: number;
  poster?: Blob;
  /** Object URL for the thumbnail (the photo, or the video's still). Revoke when done. */
  preview?: string;
}

const PHOTO_MAX_SIDE = 1600;

function canvasBlob(c: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", quality));
}

/** Photos are shrunk to 1600 px JPEG (a phone photo of 4–8 MB becomes ~300 KB): plenty to read a model plate. */
async function preparePhoto(file: File): Promise<PreparedMedia> {
  const key = crypto.randomUUID();
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await canvasBlob(c, 0.82);
    if (blob) return { key, kind: "photo", blob, mime: "image/jpeg", width: c.width, height: c.height, preview: URL.createObjectURL(blob) };
  } catch {
    // Couldn't decode here (an unusual format): send it as it is.
  }
  return { key, kind: "photo", blob: file, mime: file.type || "image/jpeg", preview: URL.createObjectURL(file) };
}

/** Videos go as they are; we take their length, size and a still from the first moment. */
async function prepareVideo(file: File): Promise<PreparedMedia> {
  const key = crypto.randomUUID();
  const url = URL.createObjectURL(file);
  const base: PreparedMedia = { key, kind: "video", blob: file, mime: file.type || "video/mp4" };
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await within(new Promise((res, rej) => ((v.onloadeddata = res), (v.onerror = rej))), 6000);
    const duration = Number.isFinite(v.duration) ? v.duration : undefined;
    v.currentTime = Math.min(0.3, (duration ?? 1) / 3);
    await within(new Promise((res) => (v.onseeked = res)), 4000).catch(() => undefined);
    const scale = Math.min(1, 640 / Math.max(v.videoWidth || 1, v.videoHeight || 1));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(v.videoWidth * scale));
    c.height = Math.max(1, Math.round(v.videoHeight * scale));
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const poster = (await canvasBlob(c, 0.72)) ?? undefined;
    return { ...base, width: v.videoWidth || undefined, height: v.videoHeight || undefined, durationSec: duration, poster, preview: poster ? URL.createObjectURL(poster) : undefined };
  } catch {
    return base;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function within<T>(p: Promise<T>, ms: number) {
  return Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

export function prepareMedia(file: File) {
  return file.type.startsWith("video/") ? prepareVideo(file) : preparePhoto(file);
}

/** Send to the supervisor, with upload progress (0–1). */
export function sendMedia(
  opts: { technicianId: string; jobId?: string; caption: string; items: PreparedMedia[]; idempotencyKey: string },
  onProgress: (p: number) => void,
) {
  const f = new FormData();
  f.set("technicianId", opts.technicianId);
  if (opts.jobId) f.set("jobId", opts.jobId);
  f.set("idempotencyKey", opts.idempotencyKey);
  f.set("caption", opts.caption);
  for (const it of opts.items) {
    const ext = it.kind === "photo" ? "jpg" : it.mime.includes("quicktime") ? "mov" : "mp4";
    f.append("file", it.blob, `${it.key}.${ext}`);
    f.append("meta", JSON.stringify({ width: it.width, height: it.height, durationSec: it.durationSec }));
    f.append("poster", it.poster ?? new Blob([]), "poster.jpg");
  }
  return new Promise<{ ok: boolean; error?: string; message?: unknown }>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/messages/media");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      try {
        const j = JSON.parse(x.responseText);
        if (x.status >= 400 || !j.ok) reject(new Error(j.error ?? "Could not send"));
        else resolve(j);
      } catch {
        reject(new Error(x.status === 413 ? "Too big to send at once" : "Could not send"));
      }
    };
    x.onerror = () => reject(new Error("No connection. Try again when you have signal."));
    x.send(f);
  });
}
