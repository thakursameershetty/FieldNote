import { existsSync } from "node:fs";
import path from "node:path";
import Image from "next/image";
import { media, mediaFallbacks } from "./media";
import { VideoPlayer } from "./VideoPlayer";
import { Arrows } from "./Arrows";

/** Each feature from the video, on its own. A clip shows once its file is in public/clips. */
const CLIPS: { file: string; still?: boolean; title: string; body: string; tags: string[] }[] = [
  {
    file: "room",
    title: "It reads the room",
    body: "On Auto, FieldNote tells a quiet room from machine noise, a TV or other people talking, and only lets the technician’s own voice through. If it gets too loud, it suggests Hold to talk. Nothing to set.",
    tags: ["Quiet", "Machine noise", "Other voices", "Hold to talk"],
  },
  {
    file: "offline",
    title: "Works with no signal",
    body: "In a basement with no network, the technician still talks. Voice notes wait on the phone and sync on their own when the signal returns, then FieldNote drafts the bill from them.",
    tags: ["Saved on the phone", "Syncs itself", "Bill from offline notes"],
  },
  {
    file: "voices",
    title: "Every language, every voice",
    body: "Pick the languages you work in, each in its own script or typed in English letters, and choose the voice FieldNote talks in. Every voice previews in the language you pick.",
    tags: ["Telugu", "Hindi", "Tamil", "Kannada", "Malayalam", "Bengali", "+ more"],
  },
  {
    file: "walkie",
    title: "Hindi ⇄ Telugu walkie",
    body: "The supervisor speaks Telugu, the technician hears Hindi, and the reply comes back in Telugu, as text and spoken aloud. Each message is filed under its job.",
    tags: ["Translated both ways", "Read aloud", "Filed to the job"],
  },
];

export function Clips() {
  const has = (f: string) => existsSync(path.join(process.cwd(), "public", "clips", f));
  const ready = CLIPS.filter((c) => has(c.still ? `${c.file}.jpg` : `${c.file}.mp4`));
  if (!ready.length) return null;
  return (
    <section id="features" className="mt-16 scroll-mt-24" aria-labelledby="clips">
      <h2 id="clips" className="text-[24px] font-semibold tracking-[-0.02em] text-ink md:text-[28px]">
        Features
      </h2>
      <p className="mt-1 max-w-2xl text-[15px] text-muted">Each feature from the video, on its own. Recorded on the live app; sound on.</p>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {ready.map((c) => (
          <article key={c.file} className="overflow-hidden rounded-[22px] border border-ink/[0.08] bg-white">
            {c.still ? (
              <Image src={`/clips/${c.file}.jpg`} alt={c.title} width={1920} height={1080} className="aspect-video w-full object-cover" />
            ) : (
              <VideoPlayer src={media(`/clips/${c.file}.mp4`)} poster={has(`${c.file}.jpg`) ? media(`/clips/${c.file}.jpg`) : undefined} fallback={mediaFallbacks(`/clips/${c.file}.mp4`)} posterFallback={has(`${c.file}.jpg`) ? mediaFallbacks(`/clips/${c.file}.jpg`) : undefined} title={c.title} rounded="rounded-none" />
            )}
            <div className="p-5">
              <h3 className="text-[18px] font-semibold text-ink"><Arrows text={c.title} /></h3>
              <p className="mt-1.5 text-[14px] leading-relaxed text-ink/75">{c.body}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {c.tags.map((t) => (
                  <span key={t} className="rounded-full bg-mist px-2.5 py-1 text-[12px] font-medium text-ink/70">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
