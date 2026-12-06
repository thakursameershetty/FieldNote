import type { NextRequest } from "next/server";
import { speak } from "@/lib/tts";
import { json } from "@/lib/http";
import { logLine } from "@/lib/util";
import { VARIANTS } from "@/lib/languages";
import { voiceById, VOICE_IDS } from "@/lib/voices";

// Every clip is generated once and kept: free-tier TTS quota is small.
const g = globalThis as unknown as { __fnVoicePreview?: Map<string, { data: Buffer; mime: string }> };
const cache = (g.__fnVoicePreview ??= new Map());

/** GET ?voice=Kore&lang=te-latn&i=1 → a short spoken sample in that voice and language. */
export async function GET(req: NextRequest) {
  const voice = req.nextUrl.searchParams.get("voice") ?? "";
  if (!VOICE_IDS.includes(voice)) return json({ ok: false, error: "Unknown voice" }, 400);
  const variant = VARIANTS[req.nextUrl.searchParams.get("lang") ?? "te"];
  if (!variant) return json({ ok: false, error: "Unknown language" }, 400);
  const i = Math.abs(Number(req.nextUrl.searchParams.get("i") ?? 0) | 0) % variant.lines.length;
  const line = variant.lines[i];
  const key = `v3|${voice}|${variant.id}|${i}`;
  try {
    let clip = cache.get(key);
    if (!clip) {
      const out = await speak(`Say warmly and naturally, like a friendly senior colleague on a phone call, in ${variant.label}: ${line}`, voiceById(voice).id);
      clip = { data: out.data, mime: out.mime };
      cache.set(key, clip);
      logLine("voice_preview", { voice, lang: variant.id, i, model: out.model, bytes: clip.data.length });
    }
    return new Response(new Uint8Array(clip.data), { headers: { "content-type": clip.mime, "cache-control": "public, max-age=604800" } });
  } catch (e) {
    // Out of quota: play any clip of this voice we already have rather than nothing.
    const any = [...cache.entries()].find(([k]) => k.startsWith(`v3|${voice}|${variant.id}|`))?.[1];
    if (any) return new Response(new Uint8Array(any.data), { headers: { "content-type": any.mime } });
    logLine("voice_preview", { ok: false, voice, error: String(e).slice(0, 200) });
    return json({ ok: false, error: "Preview unavailable right now (voice quota). The voice still works on calls." }, 503);
  }
}
