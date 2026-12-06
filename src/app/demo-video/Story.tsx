import Image from "next/image";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/Logo";

/* Static line icons (lucide shapes) so this page stays a server component. */
const I = {
  mic: <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v3" /></>,
  camera: <><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" /><circle cx="12" cy="13" r="3" /></>,
  wave: <><path d="M2 10v3" /><path d="M6 6v11" /><path d="M10 3v18" /><path d="M14 8v7" /><path d="M18 5v13" /><path d="M22 10v3" /></>,
  chat: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
  receipt: <><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 17.5v-11" /></>,
  wrench: <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />,
  box: <><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></>,
  file: <><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M16 13H8" /><path d="M16 17H8" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  check: <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><path d="m9 11 3 3L22 4" /></>,
  phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />,
};

function Glyph({ d, className = "h-[18px] w-[18px]" }: { d: ReactNode; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {d}
    </svg>
  );
}

/** Gemini-style four-point sparkle. */
function Sparkle({ id, className = "h-5 w-5" }: { id: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4285F4" />
          <stop offset="0.55" stopColor="#9B72CB" />
          <stop offset="1" stopColor="#D96570" />
        </linearGradient>
      </defs>
      <path d="M12 0C12 6.6 17.4 12 24 12 17.4 12 12 17.4 12 24 12 17.4 6.6 12 0 12 6.6 12 12 6.6 12 0Z" fill={`url(#${id})`} />
    </svg>
  );
}

function Badge({ n }: { n: string }) {
  return <span className="absolute -right-2.5 -top-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-danger px-1.5 text-[12px] font-semibold text-white ring-[3px] ring-mist">{n}</span>;
}

function Float({ className, tilt, delay, children }: { className: string; tilt: number; delay: number; children: ReactNode }) {
  return (
    <div className={`absolute hidden md:block ${className}`} style={{ rotate: `${tilt}deg` }}>
      <div className="fn-float relative w-[210px] rounded-[18px] border border-ink/[0.07] bg-white p-4 shadow-[0_18px_40px_-22px_rgba(15,15,23,0.35)]" style={{ animationDelay: `${delay}s` }}>
        {children}
      </div>
    </div>
  );
}

/** The day without FieldNote: everything arrives in a different place, in a different language. */
export function Problem() {
  return (
    <section aria-labelledby="problem" className="relative mt-14 md:h-[640px]">
      <Float className="left-[1%] top-[1%]" tilt={-3} delay={0}>
        <Badge n="23" />
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-done-bg text-[11px] font-semibold text-done">RG</span>
          <span className="text-[14px] font-semibold text-ink">Ramesh garu</span>
          <span className="ml-auto text-[11px] text-muted">9:41</span>
        </div>
        <p className="mt-2 text-[14px] text-ink">AC still not cooling. When is he coming?</p>
        <p className="mt-1 text-[11px] text-muted">WhatsApp · customer</p>
      </Float>

      <Float className="left-[37%] top-0" tilt={2} delay={1.2}>
        <div className="flex items-baseline justify-between">
          <span className="text-[14px] font-semibold text-ink">Bill No. 0412</span>
          <span className="text-[11px] text-muted">by hand</span>
        </div>
        <div className="mt-2 space-y-1 font-serif text-[14px] italic text-ink/80">
          <p className="flex justify-between"><span>Capacitor</span><span>₹450</span></p>
          <p className="flex justify-between"><span>Labour</span><span>₹300</span></p>
          <p className="flex justify-between border-t border-ink/15 pt-1 font-semibold text-ink"><span>Total</span><span><s className="mr-1.5 text-danger/70">₹800</s>₹750</span></p>
        </div>
      </Float>

      <Float className="right-[1%] top-[3%]" tilt={-2} delay={0.6}>
        <p className="text-[14px] font-semibold text-ink">Stock register</p>
        <p className="text-[11px] text-muted">Toolbox 5 · notebook, page 14</p>
        <div className="mt-2 divide-y divide-ink/10 border-y border-ink/10 font-serif text-[13px] italic text-ink/80">
          <p className="flex justify-between py-1"><span>Capacitor 2.5µF</span><span><s>6</s> 5?</span></p>
          <p className="flex justify-between py-1"><span>R32 gas can</span><span>2</span></p>
          <p className="flex justify-between py-1"><span>AC stand</span><span className="text-danger">??</span></p>
        </div>
      </Float>

      <Float className="left-0 top-[58%]" tilt={3} delay={1.8}>
        <Badge n="3" />
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-danger-bg text-danger"><Glyph d={I.phone} className="h-4 w-4" /></span>
          <div>
            <p className="text-[14px] font-semibold text-ink">Srinivas · Supervisor</p>
            <p className="text-[12px] text-danger">3 missed calls</p>
          </div>
        </div>
      </Float>

      <Float className="right-0 top-[55%]" tilt={-3} delay={0.9}>
        <Badge n="12" />
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-semibold text-ink">Imran</span>
          <span className="text-[11px] text-muted">voice note · 0:47</span>
        </div>
        <div className="mt-2 flex h-7 items-center gap-[3px]">
          {[6, 14, 9, 20, 12, 24, 8, 16, 22, 10, 18, 7, 13, 21, 9, 15, 6].map((h, i) => (
            <span key={i} className="w-[4px] rounded-full bg-signal/70" style={{ height: h }} />
          ))}
        </div>
        <p className="mt-1.5 text-[12px] italic text-muted">“Sir, customer das percent discount maang rahe hain…”</p>
      </Float>

      <Float className="bottom-0 left-[16%]" tilt={2} delay={1.5}>
        <p className="w-fit rounded-[14px] rounded-bl-sm bg-mist px-3 py-1.5 text-[13px] text-ink">Bhai, kya bola? Samajh nahi aaya</p>
        <p className="ml-auto mt-1.5 w-fit rounded-[14px] rounded-br-sm bg-signal px-3 py-1.5 text-[13px] text-white">Ardham kaaledu…</p>
        <p className="mt-1.5 text-[11px] text-muted">Hindi ⇄ Telugu, no common language</p>
      </Float>

      <Float className="bottom-[2%] right-[16%]" tilt={-2} delay={0.3}>
        <p className="text-[14px] font-semibold text-ink">Job sheet #2053</p>
        <p className="text-[11px] text-muted">Written at 8 pm, from memory</p>
        <div className="mt-2 space-y-1.5">
          <span className="block h-2 w-[85%] rounded bg-ink/10" />
          <span className="block h-2 w-[60%] rounded bg-ink/10" />
          <span className="block h-2 w-[72%] rounded bg-ink/10" />
        </div>
      </Float>

      <div className="flex h-full flex-col items-center justify-center text-center">
        <h2 id="problem" className="text-[40px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink md:text-[64px]">
          A repair team’s day
          <br />
          is <span className="text-signal">scattered.</span>
        </h2>
        <div className="mt-8 grid max-w-[480px] gap-5 text-left md:grid-cols-3">
          {[
            "Jobs and updates arrive by calls and WhatsApp.",
            "Bills and stock live in notebooks, written by hand.",
            "The supervisor and the technicians don’t share a language.",
          ].map((t) => (
            <p key={t} className="border-t border-ink/15 pt-3 text-[15px] leading-snug text-ink/75">
              {t}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- The workflow diagram: one coordinate space shared by the SVG lines and the HTML boxes ---------- */

const W = 1200;
const H = 560;
const ROWS = [60, 170, 280, 390, 500];
const IN = { x: 0, w: 262, h: 66 };
const MODEL = { x: 352, w: 250, h: 132 };
const HUB = { x: 686, w: 136, cy: 280 };
const OUT = { x: 938, w: 262, h: 66 };
const LIVE_Y = 115;
const FLASH_Y = 390;

const INPUTS = [
  { icon: I.mic, title: "Technician’s voice", sub: "Hindi · Telugu · English", to: LIVE_Y },
  { icon: I.camera, title: "Phone camera", sub: "Live view of the repair", to: LIVE_Y },
  { icon: I.wave, title: "Supervisor’s voice", sub: "Telugu: “Imran ki oka job ivvu”", to: FLASH_Y },
  { icon: I.chat, title: "Walkie messages", sub: "Any language, either way", to: FLASH_Y },
  { icon: I.receipt, title: "Photos & bills", sub: "Parts, labels, old bills", to: FLASH_Y },
];

const MODELS = [
  { y: LIVE_Y, name: "Gemini 3.8 Live", sub: "Talks and listens in real time, sees the camera, calls tools" },
  { y: FLASH_Y, name: "Gemini 3.5 Flash", sub: "Translates, summarises, reads photos, fills the job form" },
];

const OUTPUTS = [
  { icon: I.wrench, title: "Job updated", sub: "Notes, parts, status" },
  { icon: I.box, title: "Stock counted", sub: "Toolbox goes down by one" },
  { icon: I.file, title: "Invoice PDF", sub: "v1, v2… history kept" },
  { icon: I.send, title: "Customer’s WhatsApp", sub: "Bill link, sent for you" },
  { icon: I.check, title: "Supervisor approval", sub: "Summary in Telugu, one tap" },
];

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const m = (x1 + x2) / 2;
  return `M${x1} ${y1} C${m} ${y1}, ${m} ${y2}, ${x2} ${y2}`;
};
const pct = (v: number, of: number) => `${(v / of) * 100}%`;
const box = (x: number, cy: number, w: number, h: number) => ({ left: pct(x, W), top: pct(cy - h / 2, H), width: pct(w, W), height: pct(h, H) });

const EDGES = [
  ...INPUTS.map((n, i) => ({ d: curve(IN.x + IN.w, ROWS[i], MODEL.x, n.to), c: "#a3abbe" })),
  ...MODELS.map((m) => ({ d: curve(MODEL.x + MODEL.w, m.y, HUB.x, HUB.cy), c: "#8b7bd8" })),
  ...OUTPUTS.map((_, i) => ({ d: curve(HUB.x + HUB.w, HUB.cy, OUT.x, ROWS[i]), c: "#3370f7" })),
];

function Node({ icon, title, sub, style, tone = "ink" }: { icon: ReactNode; title: string; sub: string; style: React.CSSProperties; tone?: "ink" | "signal" }) {
  return (
    <div style={style} className="absolute flex items-center gap-3 rounded-[16px] border border-ink/[0.08] bg-white px-3.5 shadow-[0_10px_24px_-18px_rgba(15,15,23,0.4)]">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[11px] ${tone === "signal" ? "bg-signal/10 text-signal" : "bg-mist text-ink/70"}`}>
        <Glyph d={icon} />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold leading-tight text-ink">{title}</span>
        <span className="mt-0.5 block text-[12px] leading-tight text-muted">{sub}</span>
      </span>
    </div>
  );
}

const HEADS = [
  { at: IN.x, w: IN.w, label: "What comes in" },
  { at: MODEL.x, w: MODEL.w, label: "Gemini" },
  { at: HUB.x - 30, w: HUB.w + 60, label: "FieldNote server" },
  { at: OUT.x, w: OUT.w, label: "What gets done" },
];

/** Everything that comes in goes through Gemini, and FieldNote turns it into the records. */
export function Workflow() {
  return (
    <section aria-labelledby="how" className="mt-20">
      <h2 id="how" className="text-center text-[34px] font-semibold leading-[1.08] tracking-[-0.04em] md:text-[52px]">
        <span className="text-ink/40">FieldNote gathers it into one conversation</span>
        <br />
        <span className="text-ink">…and runs it on</span>{" "}
        <Image src="/gemini-logo.svg" alt="Gemini" width={288} height={65} unoptimized className="relative -top-[0.06em] inline h-[0.82em] w-auto align-baseline text-ink" />
      </h2>

      {/* Desktop: the block diagram */}
      <div className="mt-12 hidden md:block">
        <div className="relative mb-4 h-5">
          {HEADS.map((h) => (
            <p key={h.label} className="absolute text-center text-[12px] font-semibold uppercase tracking-[0.08em] text-muted" style={{ left: pct(h.at, W), width: pct(h.w, W) }}>
              {h.label}
            </p>
          ))}
        </div>
        <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden>
            {EDGES.map((e, i) => (
              <path key={i} d={e.d} fill="none" stroke={e.c} strokeOpacity="0.55" strokeWidth="1.6" />
            ))}
            <g className="motion-reduce:hidden">
              {EDGES.map((e, i) => (
                <circle key={i} r="4" fill={e.c}>
                  <animateMotion dur="2.6s" repeatCount="indefinite" begin={`${(i * 0.37) % 2.6}s`} path={e.d} />
                </circle>
              ))}
            </g>
          </svg>

          {INPUTS.map((n, i) => (
            <Node key={n.title} icon={n.icon} title={n.title} sub={n.sub} style={box(IN.x, ROWS[i], IN.w, IN.h)} />
          ))}

          {MODELS.map((m) => (
            <div
              key={m.name}
              style={box(MODEL.x, m.y, MODEL.w, MODEL.h)}
              className="absolute flex flex-col justify-center rounded-[20px] border border-[#9B72CB]/30 bg-gradient-to-br from-white to-[#f3efff] px-4 shadow-[0_16px_34px_-20px_rgba(91,70,190,0.45)]"
            >
              <span className="flex items-center gap-2">
                <Sparkle id={`spark-d-${m.y}`} />
                <span className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{m.name}</span>
              </span>
              <span className="mt-1.5 text-[13px] leading-snug text-ink/70">{m.sub}</span>
            </div>
          ))}

          <div style={box(HUB.x, HUB.cy, HUB.w, HUB.w)} className="absolute">
            <div className="grid h-full w-full place-items-center rounded-[28px] bg-signal text-white shadow-[0_24px_50px_-20px_rgba(51,112,247,0.7)] ring-8 ring-signal/10">
              <div className="text-center">
                <LogoMark size={40} className="mx-auto" />
                <p className="mt-2 text-[14px] font-semibold">FieldNote</p>
              </div>
            </div>
          </div>
          <p className="absolute text-center text-[11px] leading-snug text-muted" style={{ left: pct(HUB.x - 30, W), width: pct(HUB.w + 60, W), top: pct(HUB.cy + 82, H) }}>
            Checks prices and stock,
            <br />
            writes every record
          </p>

          {OUTPUTS.map((n, i) => (
            <Node key={n.title} icon={n.icon} title={n.title} sub={n.sub} tone="signal" style={box(OUT.x, ROWS[i], OUT.w, OUT.h)} />
          ))}
        </div>
      </div>

      {/* Phone: the same flow, top to bottom */}
      <div className="mt-8 flex flex-col items-center gap-3 md:hidden">
        <MobileGroup label="What comes in" items={INPUTS.map((n) => n.title)} />
        <Arrow />
        <div className="w-full space-y-2">
          {MODELS.map((m) => (
            <div key={m.name} className="rounded-[18px] border border-[#9B72CB]/30 bg-gradient-to-br from-white to-[#f3efff] p-4">
              <p className="flex items-center gap-2 text-[16px] font-semibold text-ink">
                <Sparkle id={`spark-m-${m.y}`} /> {m.name}
              </p>
              <p className="mt-1 text-[13px] text-ink/70">{m.sub}</p>
            </div>
          ))}
        </div>
        <Arrow />
        <div className="flex items-center gap-2 rounded-full bg-signal px-5 py-2.5 text-white">
          <LogoMark size={20} /> <span className="text-[15px] font-semibold">FieldNote server</span>
        </div>
        <Arrow />
        <MobileGroup label="What gets done" items={OUTPUTS.map((n) => n.title)} />
      </div>

      <p className="mt-8 text-center text-[13px] text-muted">
        The phone talks to Gemini Live directly with a short-lived token from FieldNote’s server, so the API key never reaches the phone.
      </p>
    </section>
  );
}

function MobileGroup({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="w-full">
      <p className="mb-2 text-center text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {items.map((t) => (
          <span key={t} className="rounded-full border border-ink/[0.08] bg-white px-3 py-1.5 text-[13px] text-ink">
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

function Arrow() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 4v16M6 14l6 6 6-6" />
    </svg>
  );
}
