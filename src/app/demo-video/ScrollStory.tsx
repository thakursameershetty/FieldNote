"use client";

import Image from "next/image";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LogoMark } from "@/components/Logo";
import { Glyph, I, Sparkle } from "./Story";

/*
 * One pinned scene, driven by scroll:
 *   scattered day → cards morph into pills → Gemini → FieldNote → every task done.
 * Everything lives on a fixed 1200×760 stage that is scaled to fit the screen.
 */

const SW = 1200;
const SH = 760;
const PH = 66;
const IN = { x: 0, w: 262 };
const OUT = { x: 916, w: 284 };
const IN_ROWS = [265, 380, 495, 610];
const OUT_ROWS = [240, 345, 450, 555, 660];
const MODEL = { x: 352, w: 250, h: 132 };
const LIVE_Y = 322;
const FLASH_Y = 553;
const HUB = { x: 686, w: 136, cy: 450 };

// Scroll timeline (0 → 1 over the pinned section).
const T = {
  headAOut: [0.08, 0.18],
  morph0: 0.1, // first card starts; each next one 0.02 later; each takes 0.18
  headB1: [0.26, 0.34],
  heads: [0.3, 0.38],
  inEdges: [0.38, 0.47],
  models: [0.42, 0.5],
  headB2: [0.42, 0.5],
  modelEdges: [0.52, 0.6],
  hub: [0.56, 0.64],
  outStart: 0.66, // each output 0.045 apart
  dots: [0.9, 0.93],
  done: [0.91, 0.95],
} as const;
const outAt = (row: number) => T.outStart + row * 0.045;

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const m = (x1 + x2) / 2;
  return `M${x1} ${y1} C${m} ${y1}, ${m} ${y2}, ${x2} ${y2}`;
};

/* ---------- the scattered cards ---------- */

function Badge({ n }: { n: string }) {
  return <span className="absolute -right-2.5 -top-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-danger px-1.5 text-[12px] font-semibold text-white ring-[3px] ring-mist">{n}</span>;
}

const CARDS: Record<string, ReactNode> = {
  voice: (
    <>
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
    </>
  ),
  gallery: (
    <>
      <div className="flex items-baseline justify-between">
        <span className="text-[14px] font-semibold text-ink">Gallery</span>
        <span className="text-[11px] text-muted">37 photos</span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1">
        {["E4?", "", "", "label", "", "bill", "", ""].map((t, i) => (
          <span key={i} className="grid h-8 place-items-center rounded-md bg-ink/10 text-[9px] font-semibold text-ink/50">
            {t}
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-muted">Which one was the model number?</p>
    </>
  ),
  calls: (
    <>
      <Badge n="3" />
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-danger-bg text-danger">
          <Glyph d={I.phone} className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[14px] font-semibold text-ink">Srinivas · Supervisor</p>
          <p className="text-[12px] text-danger">3 missed calls</p>
        </div>
      </div>
    </>
  ),
  chat: (
    <>
      <p className="w-fit rounded-[14px] rounded-bl-sm bg-mist px-3 py-1.5 text-[13px] text-ink">Bhai, kya bola? Samajh nahi aaya</p>
      <p className="ml-auto mt-1.5 w-fit rounded-[14px] rounded-br-sm bg-signal px-3 py-1.5 text-[13px] text-white">Ardham kaaledu…</p>
      <p className="mt-1.5 text-[11px] text-muted">Hindi ⇄ Telugu, no common language</p>
    </>
  ),
  jobsheet: (
    <>
      <p className="text-[14px] font-semibold text-ink">Job sheet #2053</p>
      <p className="text-[11px] text-muted">Written at 8 pm, from memory</p>
      <div className="mt-2 space-y-1.5">
        <span className="block h-2 w-[85%] rounded bg-ink/10" />
        <span className="block h-2 w-[60%] rounded bg-ink/10" />
        <span className="block h-2 w-[72%] rounded bg-ink/10" />
      </div>
    </>
  ),
  stock: (
    <>
      <p className="text-[14px] font-semibold text-ink">Stock register</p>
      <p className="text-[11px] text-muted">Toolbox 5 · notebook, page 14</p>
      <div className="mt-2 divide-y divide-ink/10 border-y border-ink/10 font-serif text-[13px] italic text-ink/80">
        <p className="flex justify-between py-1"><span>Capacitor 2.5µF</span><span><s>6</s> 5?</span></p>
        <p className="flex justify-between py-1"><span>R32 gas can</span><span>2</span></p>
        <p className="flex justify-between py-1"><span>AC stand</span><span className="text-danger">??</span></p>
      </div>
    </>
  ),
  bill: (
    <>
      <div className="flex items-baseline justify-between">
        <span className="text-[14px] font-semibold text-ink">Bill No. 0412</span>
        <span className="text-[11px] text-muted">by hand</span>
      </div>
      <div className="mt-2 space-y-1 font-serif text-[14px] italic text-ink/80">
        <p className="flex justify-between"><span>Capacitor</span><span>₹450</span></p>
        <p className="flex justify-between"><span>Labour</span><span>₹300</span></p>
        <p className="flex justify-between border-t border-ink/15 pt-1 font-semibold text-ink"><span>Total</span><span><s className="mr-1.5 text-danger/70">₹800</s>₹750</span></p>
      </div>
    </>
  ),
  wa: (
    <>
      <Badge n="23" />
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-done-bg text-[11px] font-semibold text-done">RG</span>
        <span className="text-[14px] font-semibold text-ink">Ramesh garu</span>
        <span className="ml-auto text-[11px] text-muted">9:41</span>
      </div>
      <p className="mt-2 text-[14px] text-ink">AC still not cooling. When is he coming?</p>
      <p className="mt-1 text-[11px] text-muted">WhatsApp · customer</p>
    </>
  ),
};

type Rect = { x: number; y: number; w: number; h: number; r: number };
const MORPHS: { key: string; from: Rect; side: "in" | "out"; row: number; icon: ReactNode; title: string; sub: string }[] = [
  { key: "voice", from: { x: 975, y: 395, w: 210, h: 134, r: -3 }, side: "in", row: 0, icon: I.mic, title: "Technician’s voice", sub: "Hindi · Telugu · English" },
  { key: "gallery", from: { x: 495, y: 600, w: 210, h: 128, r: 1 }, side: "in", row: 1, icon: I.camera, title: "Camera & photos", sub: "Live view, labels, paper bills" },
  { key: "calls", from: { x: 10, y: 420, w: 210, h: 84, r: 3 }, side: "in", row: 2, icon: I.wave, title: "Supervisor’s voice", sub: "Telugu voice notes" },
  { key: "chat", from: { x: 190, y: 572, w: 210, h: 146, r: 2 }, side: "in", row: 3, icon: I.chat, title: "Walkie messages", sub: "Any language, either way" },
  { key: "jobsheet", from: { x: 790, y: 592, w: 210, h: 112, r: -2 }, side: "out", row: 0, icon: I.wrench, title: "Job updated", sub: "Notes, parts, status" },
  { key: "stock", from: { x: 965, y: 40, w: 210, h: 152, r: -2 }, side: "out", row: 1, icon: I.box, title: "Stock counted", sub: "Toolbox count updated" },
  { key: "bill", from: { x: 480, y: 12, w: 220, h: 134, r: 2 }, side: "out", row: 2, icon: I.file, title: "Invoice PDF", sub: "v1, v2… history kept" },
  { key: "wa", from: { x: 25, y: 40, w: 210, h: 124, r: -3 }, side: "out", row: 3, icon: I.send, title: "Customer’s WhatsApp", sub: "Bill link, sent for you" },
];

function Check({ scale }: { scale: MotionValue<number> }) {
  return (
    <motion.span style={{ scale }} className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-full bg-done text-white">
      <Glyph d={<path d="M20 6 9 17l-5-5" />} className="h-4 w-4" />
    </motion.span>
  );
}

function Pill({ icon, title, sub, out, check }: { icon: ReactNode; title: string; sub: string; out?: boolean; check?: MotionValue<number> }) {
  return (
    <div className="flex h-full items-center gap-3 px-3.5">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[11px] ${out ? "bg-signal/10 text-signal" : "bg-mist text-ink/70"}`}>
        <Glyph d={icon} />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold leading-tight text-ink">{title}</span>
        <span className="mt-0.5 block text-[12px] leading-tight text-muted">{sub}</span>
      </span>
      {check && <Check scale={check} />}
    </div>
  );
}

function Morph({ m, i, p }: { m: (typeof MORPHS)[number]; i: number; p: MotionValue<number> }) {
  const to: Rect = m.side === "in" ? { x: IN.x, y: IN_ROWS[m.row] - PH / 2, w: IN.w, h: PH, r: 0 } : { x: OUT.x, y: OUT_ROWS[m.row] - PH / 2, w: OUT.w, h: PH, r: 0 };
  const s = T.morph0 + i * 0.02;
  const e = s + 0.18;
  const d0 = outAt(m.row);
  const left = useTransform(p, [s, e], [m.from.x, to.x]);
  const top = useTransform(p, [s, e], [m.from.y, to.y]);
  const width = useTransform(p, [s, e], [m.from.w, to.w]);
  const height = useTransform(p, [s, e], [m.from.h, to.h]);
  const rotate = useTransform(p, [s, e], [m.from.r, to.r]);
  const cardOp = useTransform(p, [s, s + 0.07], [1, 0]);
  const pillOp = useTransform(p, [s + 0.03, s + 0.1], [0, 1]);
  // Tasks wait, faded and dashed, until FieldNote does them.
  const out = m.side === "out";
  const opacity = useTransform(p, [s, e, d0, d0 + 0.04], [1, out ? 0.45 : 1, out ? 0.45 : 1, 1]);
  const dashed = useTransform(p, [e - 0.04, e, d0, d0 + 0.04], [0, out ? 1 : 0, out ? 1 : 0, 0]);
  const check = useTransform(p, [d0 + 0.01, d0 + 0.04], [0, 1]);
  return (
    <motion.div style={{ left, top, width, height, rotate, opacity }} className="absolute rounded-[18px] border border-ink/[0.07] bg-white shadow-[0_16px_36px_-22px_rgba(15,15,23,0.4)]">
      <motion.div style={{ opacity: dashed }} className="pointer-events-none absolute -inset-px rounded-[18px] border-2 border-dashed border-ink/25 bg-mist" />
      <motion.div style={{ opacity: cardOp }} className="absolute inset-0 w-[210px] p-4">
        {CARDS[m.key]}
      </motion.div>
      <motion.div style={{ opacity: pillOp }} className="absolute inset-0">
        <Pill icon={m.icon} title={m.title} sub={m.sub} out={out} check={out ? check : undefined} />
      </motion.div>
    </motion.div>
  );
}

/* ---------- the diagram ---------- */

const IN_EDGES = [
  { from: 0, to: LIVE_Y },
  { from: 1, to: LIVE_Y },
  { from: 1, to: FLASH_Y },
  { from: 2, to: FLASH_Y },
  { from: 3, to: FLASH_Y },
].map((e) => ({ d: curve(IN.x + IN.w, IN_ROWS[e.from], MODEL.x, e.to), c: "#a3abbe", at: T.inEdges as readonly number[] }));
const MODEL_EDGES = [LIVE_Y, FLASH_Y].map((y) => ({ d: curve(MODEL.x + MODEL.w, y, HUB.x, HUB.cy), c: "#8b7bd8", at: T.modelEdges as readonly number[] }));
const OUT_EDGES = OUT_ROWS.map((y, i) => ({ d: curve(HUB.x + HUB.w, HUB.cy, OUT.x, y), c: "#3370f7", at: [outAt(i) - 0.03, outAt(i) + 0.01] }));
const EDGES = [...IN_EDGES, ...MODEL_EDGES, ...OUT_EDGES];

function Edge({ d, c, at, p }: { d: string; c: string; at: readonly number[]; p: MotionValue<number> }) {
  const pathLength = useTransform(p, [at[0], at[1]], [0, 1]);
  const opacity = useTransform(p, [at[0], at[0] + 0.005], [0, 0.6]);
  return <motion.path d={d} fill="none" stroke={c} strokeWidth="1.8" style={{ pathLength, opacity }} />;
}

function Fade({ p, at, children, className, style, rise = 16 }: { p: MotionValue<number>; at: readonly number[]; children: ReactNode; className?: string; style?: React.CSSProperties; rise?: number }) {
  const opacity = useTransform(p, [at[0], at[1]], [0, 1]);
  const y = useTransform(p, [at[0], at[1]], [rise, 0]);
  const scale = useTransform(p, [at[0], at[1]], [0.94, 1]);
  return (
    <motion.div style={{ ...style, opacity, y, scale }} className={className}>
      {children}
    </motion.div>
  );
}

export function ScrollStory() {
  const section = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.8);
  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });

  useEffect(() => {
    const fit = () => {
      const w = frame.current?.clientWidth ?? SW;
      setK(Math.min(w / SW, (window.innerHeight - 40) / SH));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (frame.current) ro.observe(frame.current);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  const headAOp = useTransform(p, T.headAOut as unknown as number[], [1, 0]);
  const headAY = useTransform(p, T.headAOut as unknown as number[], [0, -40]);
  const hintOp = useTransform(p, [0, 0.04], [1, 0]);
  const dotsOp = useTransform(p, T.dots as unknown as number[], [0, 1]);

  return (
    <section ref={section} aria-label="The problem, and how FieldNote solves it with Gemini" className="relative mt-10 h-[520vh]">
      <div ref={frame} className="sticky top-0 flex h-dvh items-center justify-center overflow-hidden">
        <div className="relative shrink-0" style={{ width: SW, height: SH, transform: `scale(${k})` }}>
          {/* Heading A: the problem */}
          <motion.div style={{ opacity: headAOp, y: headAY }} className="absolute inset-x-0 top-[262px] flex flex-col items-center text-center">
            <h2 className="text-[68px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">
              A repair team’s day
              <br />
              is <span className="text-signal">scattered.</span>
            </h2>
            <div className="mt-8 grid max-w-[480px] grid-cols-3 gap-5 text-left">
              {["Jobs and updates arrive by calls and WhatsApp.", "Bills and stock live in notebooks, written by hand.", "The supervisor and the technicians don’t share a language."].map((t) => (
                <p key={t} className="border-t border-ink/15 pt-3 text-[15px] leading-snug text-ink/75">
                  {t}
                </p>
              ))}
            </div>
          </motion.div>

          {/* Heading B: the answer */}
          <div className="absolute inset-x-0 top-0 text-center text-[50px] font-semibold leading-[1.1] tracking-[-0.04em]">
            <Fade p={p} at={T.headB1} rise={20}>
              <p className="text-ink/40">FieldNote gathers it into one conversation</p>
            </Fade>
            <Fade p={p} at={T.headB2} rise={20}>
              <p className="text-ink">
                …and runs it on{" "}
                <Image src="/gemini-logo.svg" alt="Gemini" width={288} height={65} unoptimized className="relative -top-[3px] inline h-[42px] w-auto align-baseline" />
              </p>
            </Fade>
          </div>

          {/* Column labels */}
          <Fade p={p} at={T.heads} rise={0} className="absolute inset-x-0 top-[176px] text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">
            <span className="absolute text-center" style={{ left: IN.x, width: IN.w }}>What comes in</span>
            <span className="absolute text-center" style={{ left: MODEL.x, width: MODEL.w }}>Gemini</span>
            <span className="absolute text-center" style={{ left: HUB.x - 40, width: HUB.w + 80 }}>FieldNote server</span>
            <span className="absolute text-center" style={{ left: OUT.x, width: OUT.w }}>What gets done</span>
          </Fade>

          {/* Lines */}
          <svg viewBox={`0 0 ${SW} ${SH}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            {EDGES.map((e, i) => (
              <Edge key={i} {...e} p={p} />
            ))}
            <motion.g style={{ opacity: dotsOp }} className="motion-reduce:hidden">
              {EDGES.map((e, i) => (
                <circle key={i} r="4" fill={e.c}>
                  <animateMotion dur="2.6s" repeatCount="indefinite" begin={`${(i * 0.37) % 2.6}s`} path={e.d} />
                </circle>
              ))}
            </motion.g>
          </svg>

          {/* Gemini */}
          {[
            { y: LIVE_Y, name: "Gemini 3.8 Live", sub: "Talks and listens in real time, sees the camera, calls tools" },
            { y: FLASH_Y, name: "Gemini 3.5 Flash", sub: "Translates, summarises, reads photos, fills the job form" },
          ].map((m) => (
            <Fade
              key={m.name}
              p={p}
              at={T.models}
              style={{ left: MODEL.x, top: m.y - MODEL.h / 2, width: MODEL.w, height: MODEL.h }}
              className="absolute flex flex-col justify-center rounded-[20px] border border-[#9B72CB]/30 bg-gradient-to-br from-white to-[#f3efff] px-4 shadow-[0_16px_34px_-20px_rgba(91,70,190,0.45)]"
            >
              <span className="flex items-center gap-2">
                <Sparkle className="h-6 w-6" />
                <span className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{m.name}</span>
              </span>
              <span className="mt-1.5 text-[13px] leading-snug text-ink/70">{m.sub}</span>
            </Fade>
          ))}

          {/* FieldNote */}
          <Fade p={p} at={T.hub} rise={0} style={{ left: HUB.x, top: HUB.cy - HUB.w / 2, width: HUB.w, height: HUB.w }} className="absolute">
            <div className="grid h-full w-full place-items-center rounded-[28px] bg-signal text-white shadow-[0_24px_50px_-20px_rgba(51,112,247,0.7)] ring-8 ring-signal/10">
              <div className="text-center">
                <LogoMark size={40} className="mx-auto" />
                <p className="mt-2 text-[14px] font-semibold">FieldNote</p>
              </div>
            </div>
            <p className="absolute -inset-x-10 top-[150px] text-center text-[11px] leading-snug text-muted">
              Checks prices and stock,
              <br />
              writes every record
            </p>
          </Fade>

          {/* The cards, then the pills */}
          {MORPHS.map((m, i) => (
            <Morph key={m.key} m={m} i={i} p={p} />
          ))}
          <Approval p={p} />

          {/* The end */}
          <Fade p={p} at={T.done} rise={10} className="absolute inset-x-0 top-[718px] text-center text-[17px] font-semibold text-done">
            ✓ Every task done, in one conversation. Nobody typed, nobody wrote a bill.
          </Fade>
          <motion.p style={{ opacity: hintOp }} className="absolute inset-x-0 top-[742px] text-center text-[13px] font-semibold text-muted">
            Scroll ↓
          </motion.p>
        </div>
      </div>
    </section>
  );
}

/** The one task with no paper version: it only exists because FieldNote asks. */
function Approval({ p }: { p: MotionValue<number> }) {
  const d0 = outAt(4);
  const check = useTransform(p, [d0 + 0.01, d0 + 0.04], [0, 1]);
  return (
    <Fade p={p} at={[d0 - 0.02, d0 + 0.03]} rise={0} style={{ left: OUT.x, top: OUT_ROWS[4] - PH / 2, width: OUT.w, height: PH }} className="absolute rounded-[18px] border border-ink/[0.07] bg-white shadow-[0_16px_36px_-22px_rgba(15,15,23,0.4)]">
      <Pill icon={I.check} title="Supervisor approval" sub="Telugu summary, one tap" out check={check} />
    </Fade>
  );
}
