import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "FieldNote · Demo video",
  description: "FieldNote, a voice assistant for appliance technicians in India: the demo.",
};

const FILE = "fieldnote-demo.mp4";

/** The demo video for the hackathon submission, with links to try the app. */
export default function DemoVideo() {
  const ready = existsSync(path.join(process.cwd(), "public", FILE));
  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col px-5 py-10">
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-signal">Build with Google Gemini · Team Cookie</p>
      <h1 className="mt-2 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-ink md:text-[44px]">FieldNote</h1>
      <p className="mt-2 max-w-2xl text-[17px] text-muted">
        A voice assistant for appliance technicians in India. The technician talks in Hindi, Telugu or English; the job, stock, bill and customer message update
        themselves, and the supervisor hears it in their own language.
      </p>

      <div className="mt-7 overflow-hidden rounded-[24px] bg-ink shadow-[0_30px_60px_-30px_rgba(15,15,23,0.6)]">
        {ready ? (
          <video src={`/${FILE}`} controls playsInline preload="metadata" className="aspect-video w-full bg-black" />
        ) : (
          <div className="grid aspect-video w-full place-items-center px-6 text-center text-white/80">
            <div>
              <p className="text-[20px] font-semibold text-white">The demo video is being uploaded</p>
              <p className="mt-2 text-[15px]">Meanwhile, try the live app below.</p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-3 md:grid-cols-2">
        <Link href="/" className="rounded-[20px] border border-ink/[0.08] bg-white p-5 transition hover:border-signal/40">
          <p className="text-[16px] font-semibold text-ink">Technician app →</p>
          <p className="mt-1 text-[14px] text-muted">Open on a phone in Chrome and allow the mic. Tap Job #2041 and describe a repair in any language.</p>
        </Link>
        <Link href="/supervisor" className="rounded-[20px] border border-ink/[0.08] bg-white p-5 transition hover:border-signal/40">
          <p className="text-[16px] font-semibold text-ink">Supervisor console →</p>
          <p className="mt-1 text-[14px] text-muted">PIN 2041. Approve requests, chat across languages, add to bills.</p>
        </Link>
      </div>
    </main>
  );
}
