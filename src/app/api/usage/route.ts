import type { NextRequest } from "next/server";
import { checkPin, json } from "@/lib/http";
import { fastModel, liveModel, noteModel } from "@/lib/live-config";
import { TTS_MODELS } from "@/lib/tts";
import { snapshot } from "@/lib/usage";

/** Gemini requests so far, per model, against the limits in GEMINI_LIMITS. Supervisor only. */
export async function GET(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  const roles: Record<string, string> = {
    [liveModel()]: "Voice calls",
    [noteModel()]: "Notes, summaries, translation",
    [fastModel()]: "Quick tasks, fallback",
    [TTS_MODELS[0]]: "Spoken messages",
  };
  const rows = snapshot([liveModel(), noteModel(), fastModel(), TTS_MODELS[0]]).map((r) => ({ ...r, role: roles[r.model] ?? "Other" }));
  const worst = rows.some((r) => r.level === "blocked") ? "blocked" : rows.some((r) => r.level === "high") ? "high" : "ok";
  return json({ ok: true, level: worst, rows });
}
