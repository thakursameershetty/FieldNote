import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { Clips } from "./Clips";
import { ScrollStory } from "./ScrollStory";
import { ScrollPill, VideoPlayer } from "./VideoPlayer";
import { Problem, Workflow } from "./Story";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "FieldNote · Demo video",
  description: "FieldNote, a voice assistant for appliance technicians in India: the demo.",
};

const FILE = "fieldnote-demo.mp4";

const MODELS = [
  {
    name: "Gemini 3.8 Live",
    id: "gemini-3.8-live",
    role: "The voice on the technician’s phone",
    points: [
      "Two-way audio in real time: Hindi, Telugu, English or a mix",
      "Stops the moment the technician cuts in",
      "Sees through the camera to guide a repair",
      "Calls FieldNote’s tools: propose_close_out, commit_close_out, request_approval, ask_supervisor, log_finding, send_invoice",
    ],
  },
  {
    name: "Gemini 3.5 Flash",
    id: "gemini-3.5-flash",
    role: "The work behind the scenes",
    points: [
      "Turns the supervisor’s Telugu voice note into a job form",
      "Translates walkie messages between Hindi, Telugu and English",
      "Summarises an approval request in the supervisor’s language",
      "Reads photos and paper bills into notes and line items",
      "Falls back to Gemini 3.5 Flash-Lite when busy; Gemini Flash TTS speaks replies aloud",
    ],
  },
];



/** The demo video for the hackathon submission, with links to try the app. */
export default function DemoVideo() {
  const ready = existsSync(path.join(process.cwd(), "public", FILE));
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-10">
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-signal">Build with Google Gemini · Team Cookie</p>
      <h1 className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-ink md:text-[44px]">FieldNote</h1>
      <p className="mt-2 max-w-2xl text-[17px] text-muted">
        A voice assistant for appliance technicians in India. The technician talks in Hindi, Telugu or English; the job, stock, bill and customer message update
        themselves, and the supervisor hears it in their own language.
      </p>

      <div data-main-video className="mt-7 rounded-[24px] shadow-[0_30px_60px_-30px_rgba(15,15,23,0.6)]">
        {ready ? (
          <VideoPlayer src={`/${FILE}`} />
        ) : (
          <div className="grid aspect-video w-full place-items-center rounded-[24px] bg-ink px-6 text-center text-white/80">
            <div>
              <p className="text-[20px] font-semibold text-white">The demo video is being uploaded</p>
              <p className="mt-2 text-[15px]">Meanwhile, try the live app below.</p>
            </div>
          </div>
        )}
      </div>
      <ScrollPill />

      <div id="story" className="scroll-mt-0">
      <div className="hidden md:block">
        <ScrollStory />
      </div>
      <div className="md:hidden">
        <Problem />
        <Workflow />
      </div>
      </div>

      <Clips />

      <section className="mt-14" aria-labelledby="models">
        <h2 id="models" className="text-[24px] font-semibold tracking-[-0.02em] text-ink md:text-[28px]">
          The two Gemini models, in detail
        </h2>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {MODELS.map((m) => (
            <div key={m.id} className="rounded-[20px] border border-ink/[0.08] bg-white p-5">
              <p className="text-[19px] font-semibold text-ink">{m.name}</p>
              <p className="mt-0.5 font-mono text-[12px] text-muted">{m.id}</p>
              <p className="mt-3 text-[14px] font-semibold text-signal">{m.role}</p>
              <ul className="mt-2 space-y-1.5 text-[14px] text-ink/80">
                {m.points.map((pt) => (
                  <li key={pt} className="flex gap-2">
                    <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

      </section>

      <h2 className="mt-12 text-[24px] font-semibold tracking-[-0.02em] text-ink md:text-[28px]">Try it</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <Link href="/" className="rounded-[20px] border border-ink/[0.08] bg-white p-5 transition hover:border-signal/40">
          <p className="text-[16px] font-semibold text-ink">Technician app →</p>
          <p className="mt-1 text-[14px] text-muted">Open on a phone in Chrome and allow the mic. Pick who you are, tap a job and describe the repair in any language.</p>
        </Link>
        <Link href="/supervisor" className="rounded-[20px] border border-ink/[0.08] bg-white p-5 transition hover:border-signal/40">
          <p className="text-[16px] font-semibold text-ink">Supervisor console →</p>
          <p className="mt-1 text-[14px] text-muted">Demo PIN 2041. Approve requests, chat across languages, add to bills.</p>
        </Link>
      </div>
    </main>
  );
}
