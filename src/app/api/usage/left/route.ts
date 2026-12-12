import { json } from "@/lib/http";
import { fastModel, liveModel, noteModel } from "@/lib/live-config";
import { TTS_MODELS } from "@/lib/tts";
import { snapshot } from "@/lib/usage";

/**
 * What the technician's phone shows: requests left today per feature and when the
 * daily count resets. No PIN: it holds only counts, no model or key details.
 */
export async function GET() {
  const roles: [string, string][] = [
    [liveModel(), "Voice calls"],
    [noteModel(), "Notes and translation"],
    [fastModel(), "Quick tasks"],
    [TTS_MODELS[0], "Spoken messages"],
  ];
  const rows = snapshot(roles.map(([m]) => m));
  const out = roles.map(([m, role]) => {
    const r = rows.find((x) => x.model === m)!;
    return { role, today: r.today, dayLimit: r.dayLimit, left: r.left, level: r.level, retryAfterMs: r.retryAfterMs };
  });
  return json({ ok: true, resetsAt: rows[0]?.resetsAt, level: out.some((r) => r.level === "blocked") ? "blocked" : out.some((r) => r.level === "high") ? "high" : "ok", rows: out });
}
