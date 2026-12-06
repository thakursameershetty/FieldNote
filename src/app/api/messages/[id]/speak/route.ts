import type { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { VARIANTS } from "@/lib/languages";
import { getStore } from "@/lib/store";
import { speak } from "@/lib/tts";
import type { VoiceMessage } from "@/lib/types";
import { logLine } from "@/lib/util";

// Distinct from the live agent's voice, so a relayed message never sounds like the AI talking.
const VOICE = { supervisor: "Orus", technician: "Achird" } as const;

// Two people asking for the same clip at once make one TTS call.
const g = globalThis as unknown as { __fnSpeak?: Map<string, Promise<{ data: Buffer; mime: string }>> };
const inflight = (g.__fnSpeak ??= new Map());

/**
 * GET ?lang=hi → the message spoken in the listener's language (its translation, read aloud).
 * Generated once, kept with the message's audio; 503 when out of TTS quota (play the original).
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/messages/[id]/speak">) {
  const { id } = await ctx.params;
  const lang = req.nextUrl.searchParams.get("lang") ?? "";
  const store = await getStore();
  const msg = await store.get<VoiceMessage>("messages", id);
  // A typed message in the listener's own language is read as written.
  const text = msg?.translations?.[lang] ?? (msg?.typed && (!msg.lang || msg.lang === lang) ? msg.transcript : undefined);
  if (!msg || !text) return json({ ok: false, error: "No translation for that language" }, 404);

  const key = `${id}~${lang}`;
  const send = (a: { data: Buffer; mime: string }) =>
    new Response(new Uint8Array(a.data), { headers: { "content-type": a.mime, "cache-control": "private, max-age=86400" } });
  const kept = await store.get<{ data: string; mime: string }>("messageAudio", key);
  if (kept) return send({ data: Buffer.from(kept.data, "base64"), mime: kept.mime });

  try {
    let job = inflight.get(key);
    if (!job) {
      const label = VARIANTS[lang]?.label ?? lang;
      job = speak(`Read this short walkie-talkie message aloud in ${label}, naturally, like a colleague on the phone. Say only the message: ${text}`, VOICE[msg.from]).then(async (out) => {
        await store.set("messageAudio", key, { data: out.data.toString("base64"), mime: out.mime });
        logLine("message_speak", { id, lang, model: out.model, bytes: out.data.length });
        return out;
      });
      inflight.set(key, job);
      job.finally(() => inflight.delete(key)).catch(() => undefined);
    }
    return send(await job);
  } catch (e) {
    logLine("message_speak", { ok: false, id, lang, error: String(e).slice(0, 200) });
    return json({ ok: false, error: "Voice unavailable right now. Play the original." }, 503);
  }
}
