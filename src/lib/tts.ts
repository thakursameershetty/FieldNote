import { generateWithFallback } from "./gemini";

export const TTS_MODELS = [process.env.TTS_MODEL || "gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview"];

/** Raw 16-bit PCM (what some TTS models return) → WAV the browser can play. */
export function pcmToWav(pcm: Buffer, rate: number) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** Speak a line with a Gemini voice. Returns a playable WAV. */
export async function speak(prompt: string, voiceName: string, timeoutMs = 25_000) {
  const res = await generateWithFallback(
    TTS_MODELS,
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
    },
    timeoutMs,
  );
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!part?.data) throw new Error("No audio returned");
  const raw = Buffer.from(part.data, "base64");
  const mime = part.mimeType ?? "audio/wav";
  const rate = Number(mime.match(/rate=(\d+)/)?.[1] ?? 24000);
  return { data: mime.includes("wav") ? raw : pcmToWav(raw, rate), mime: "audio/wav", model: res.modelUsed };
}
