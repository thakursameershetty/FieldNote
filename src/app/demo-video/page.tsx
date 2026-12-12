import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { BadgeCheck, ChevronRight, Database, LayoutDashboard, RotateCcw, Smartphone } from "lucide-react";
import Link from "next/link";
import { Clips } from "./Clips";
import { Arrows } from "./Arrows";
import { Dock } from "./Dock";
import { media, mediaFallbacks } from "./media";
import { Nav } from "./Nav";
import { ScrollStory } from "./ScrollStory";
import { VideoPlayer } from "./VideoPlayer";
import { Problem, Workflow } from "./Story";

/** Where each section of the demo video starts, in seconds. */
const CHAPTERS = [
  { t: 0, title: "Meet Srinivas's team" },
  { t: 22.3, title: "Assign a job by voice" },
  { t: 35.4, title: "Close the job, send the bill" },
  { t: 70.4, title: "Help on camera" },
  { t: 88.9, title: "Ask the supervisor" },
  { t: 109.2, title: "It reads the room" },
  { t: 116.4, title: "Hindi ⇄ Telugu walkie" },
  { t: 143.5, title: "Works with no signal" },
  { t: 162.0, title: "Every language, every voice" },
  { t: 176.2, title: "Wrap-up" },
];

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "FieldNote · Demo video",
  description: "FieldNote, a voice assistant for appliance technicians in India: the demo.",
};

/** A name of its own (not the old cut's), so an older copy on the CDN can never play under these chapters. */
const FILE = "fieldnote-demo-final.mp4";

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



const FACTS = [
  {
    Icon: BadgeCheck,
    title: "A working app, not a mock-up",
    body: "Everything in the video is the live app: real Gemini calls, real bills, stock and chats, on a phone and a laptop. Open it and try it yourself.",
  },
  {
    Icon: Database,
    title: "Starts with sample data",
    body: "A small Vizag team with jobs and stock is loaded, so you can try it straight away. Add your own jobs and people alongside them.",
  },
  {
    Icon: RotateCcw,
    title: "Reset demo restores it",
    body: "In the supervisor console (PIN 2041), Reset demo clears everything you changed and loads the sample data again.",
  },
];

const TRY = [
  {
    href: "/",
    Icon: Smartphone,
    kicker: "On a phone",
    title: "Technician app",
    body: "Pick who you are, tap a job and describe the repair in Telugu, Hindi or English. FieldNote fills the job and the bill.",
    tags: ["Chrome", "Allow the mic", "Any language"],
    card: "bg-gradient-to-br from-[#3b74f6] to-[#1d4fd8] text-white",
    glow: "bg-white/25",
  },
  {
    href: "/supervisor",
    Icon: LayoutDashboard,
    kicker: "On a laptop",
    title: "Supervisor console",
    body: "Approve requests from a summary in your language, talk to the team across languages and add to bills.",
    tags: ["Demo PIN 2041", "Approvals", "Hindi ⇄ Telugu"],
    card: "bg-gradient-to-br from-[#22232b] to-[#0f1017] text-white",
    glow: "bg-[#5b8cff]/30",
  },
];

/** The demo video for the hackathon submission, with links to try the app. */
export default function DemoVideo() {
  const ready = existsSync(path.join(process.cwd(), "public", FILE));
  return (
    <>
    <Nav pdf={media("/fieldnote-deck.pdf")} pptx={media("/fieldnote-deck.pptx")} />
    <main id="video" className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 pb-10 pt-24">
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-signal">Build with Google Gemini · Team Cookie</p>
      <h1 className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-ink md:text-[44px]">FieldNote</h1>
      <p className="mt-2 max-w-2xl text-[17px] text-muted">
        A voice assistant for appliance technicians in India. The technician talks in Hindi, Telugu or English; the job, stock, bill and customer message update
        themselves, and the supervisor hears it in their own language.
      </p>

      <div data-main-video className="mt-7 rounded-[24px] shadow-[0_30px_60px_-30px_rgba(15,15,23,0.6)]">
        {ready ? (
          <VideoPlayer src={media(`/${FILE}`)} fallback={mediaFallbacks(`/${FILE}`)} label="Play" speed={1} rates={[0.75, 1, 1.25]} chapters={CHAPTERS} globalKeys />
        ) : (
          <div className="grid aspect-video w-full place-items-center rounded-[24px] bg-ink px-6 text-center text-white/80">
            <div>
              <p className="text-[20px] font-semibold text-white">The demo video is being uploaded</p>
              <p className="mt-2 text-[15px]">Meanwhile, try the live app below.</p>
            </div>
          </div>
        )}
      </div>

      <section aria-label="About this demo" className="mt-6 grid gap-3 md:grid-cols-3">
        {FACTS.map((f) => (
          <div key={f.title} className="flex gap-3.5 rounded-[20px] border border-ink/[0.08] bg-white p-5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-signal/10 text-signal">
              <f.Icon className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-[16px] font-semibold text-ink">{f.title}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-muted">{f.body}</p>
            </div>
          </div>
        ))}
      </section>

      <Clips />

      <div id="story" className="mt-16 scroll-mt-0">
        <div className="hidden md:block">
          <ScrollStory />
        </div>
        <div className="md:hidden">
          <Problem />
          <Workflow />
        </div>
      </div>

      <section id="models" className="mt-14 scroll-mt-24" aria-labelledby="models-h">
        <h2 id="models-h" className="text-[24px] font-semibold tracking-[-0.02em] text-ink md:text-[28px]">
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

      <h2 id="try" className="mt-12 scroll-mt-24 text-[24px] font-semibold tracking-[-0.02em] text-ink md:text-[28px]">Try it</h2>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {TRY.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={`group relative flex flex-col overflow-hidden rounded-[26px] p-6 shadow-[0_24px_50px_-28px_rgba(15,15,23,0.55)] transition duration-300 hover:-translate-y-0.5 md:p-7 ${t.card}`}
          >
            <span aria-hidden className={`pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full blur-3xl ${t.glow}`} />
            <div className="relative flex items-start justify-between gap-4">
              <span className="grid h-12 w-12 place-items-center rounded-[14px] bg-white/15 ring-1 ring-white/25">
                <t.Icon className="h-6 w-6" aria-hidden />
              </span>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-ink transition duration-300 group-hover:translate-x-1">
                <ChevronRight className="h-5 w-5" strokeWidth={2.4} aria-hidden />
              </span>
            </div>
            <p className="relative mt-6 text-[13px] font-semibold uppercase tracking-[0.08em] text-white/70">{t.kicker}</p>
            <p className="relative mt-1 text-[24px] font-semibold tracking-[-0.02em]">{t.title}</p>
            <p className="relative mt-2 max-w-md text-[15px] leading-relaxed text-white/80">{t.body}</p>
            <div className="relative mt-5 flex flex-wrap gap-2">
              {t.tags.map((g) => (
                <span key={g} className="rounded-full bg-white/12 px-3 py-1 text-[12px] font-medium text-white/90 ring-1 ring-white/20">
                  <Arrows text={g} />
                </span>
              ))}
            </div>
          </Link>
        ))}
      </div>

      <Dock />
    </main>
    </>
  );
}
