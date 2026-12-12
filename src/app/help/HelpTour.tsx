"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { cn } from "@/lib/utils";

type Slide = {
  id: string;
  who: "Technician" | "Supervisor" | "Technician & supervisor";
  /** phone: a full phone screen · window: part of the supervisor's console */
  device: "phone" | "window";
  img: string;
  alt: string;
  title: string;
  body: string;
  /** Card colours: two stops of FieldNote's blues and violets. */
  tint: string;
};

export const SLIDES: Slide[] = [
  {
    id: "day",
    who: "Technician",
    device: "phone",
    img: "/help/home.webp",
    alt: "Ravi's home screen: four jobs for today, his toolbox and Get help on camera",
    title: "Your day, at a glance",
    body: "Today's jobs, your toolbox, and a ping with a banner the moment the supervisor gives you a new one.",
    tint: "from-[#5B8CFF] to-[#3370F7]",
  },
  {
    id: "talk",
    who: "Technician",
    device: "phone",
    img: "/help/talk.webp",
    alt: "A job open in FieldNote Live, asking what was fixed, with the Tap to talk orb",
    title: "Open a job and just talk",
    body: "Tap the orb and say what you did, in Telugu, Hindi, English or a mix. No forms, no typing.",
    tint: "from-[#6C7BFF] to-[#4B4FE0]",
  },
  {
    id: "bill",
    who: "Technician",
    device: "phone",
    img: "/help/bill.webp",
    alt: "A live call with a 10% discount waiting for the supervisor",
    title: "It reads the bill back",
    body: "FieldNote prices the parts and reads the total back. Say “yes” and the job closes. Discounts wait for the supervisor while you keep talking.",
    tint: "from-[#7A6BFF] to-[#5A43E0]",
  },
  {
    id: "done",
    who: "Technician",
    device: "phone",
    img: "/help/done.webp",
    alt: "A closed job with the bill, its history v1 and v2, and Add to bill",
    title: "Bills that keep up",
    body: "Job, stock and invoice update together. Add work later and a new bill is made, with the old one kept.",
    tint: "from-[#2FB7A0] to-[#1B8F86]",
  },
  {
    id: "camera",
    who: "Technician",
    device: "phone",
    img: "/help/camera.webp",
    alt: "The Help with what? sheet listing the technician's jobs",
    title: "Help on camera",
    body: "Point the phone at the appliance. FieldNote reads model plates, spots parts and talks you through the fix.",
    tint: "from-[#3D8BFF] to-[#2457D6]",
  },
  {
    id: "room",
    who: "Technician",
    device: "phone",
    img: "/help/listening.webp",
    alt: "The Listening sheet: Auto, Normal, Noisy place and Hold to talk",
    title: "It reads the room",
    body: "On Auto it tells your voice from fans, compressors, a TV or other people, and from its own voice echoing in a small room. Too loud? Switch to Hold to talk.",
    tint: "from-[#5C6BC0] to-[#3949AB]",
  },
  {
    id: "offline",
    who: "Technician",
    device: "phone",
    img: "/help/offline.webp",
    alt: "A job in offline mode with Tap to record",
    title: "Works with no signal",
    body: "In a basement? Record a voice note. It waits on the phone and becomes a priced bill when the signal is back.",
    tint: "from-[#E0A13A] to-[#C2761B]",
  },
  {
    id: "voices",
    who: "Technician",
    device: "phone",
    img: "/help/voices.webp",
    alt: "Choose voice: Kavya, Arjun, Vikram and more, with language samples",
    title: "Your language, your voice",
    body: "Pick the languages you speak and the voice FieldNote talks in. Play a sample of each before you choose.",
    tint: "from-[#B06CFF] to-[#7A4BE6]",
  },
  {
    id: "toolbox",
    who: "Technician",
    device: "phone",
    img: "/help/toolbox.webp",
    alt: "Toolbox 3: parts on hand, what's low and what's out",
    title: "Your toolbox, live",
    body: "See what's in stock, what's low and what's out for your jobs. Parts you use come off by themselves.",
    tint: "from-[#3FA36B] to-[#22804E]",
  },
  {
    id: "walkie",
    who: "Technician & supervisor",
    device: "phone",
    img: "/help/walkie.webp",
    alt: "Imran's phone: the supervisor's Telugu voice note shown in Hindi, Hold to reply, and Imran's answer",
    title: "Talk across languages",
    body: "Hold to talk. Srinivas speaks Telugu and Imran hears Hindi; Imran answers in Hindi and Srinivas hears Telugu. Each note is added to the job.",
    tint: "from-[#4A82FF] to-[#7A5AF0]",
  },
  {
    id: "approvals",
    who: "Supervisor",
    device: "window",
    img: "/help/approvals-console.webp",
    alt: "The supervisor console with a discount request summarised in Telugu",
    title: "Approve in one tap",
    body: "Discounts, warranty and big bills arrive with a summary in the supervisor's language. Approve or reject; the technician hears it at once. No answer in 5 minutes? Discounts and warranty go at the normal price; big bills wait. In demo mode, requests approve themselves after 5 seconds.",
    tint: "from-[#3370F7] to-[#2152D9]",
  },
];

function Device({ s }: { s: Slide }) {
  if (s.device === "window") {
    // A slice of the supervisor's console, in a browser-like window; the card cuts off its bottom.
    return (
      <div className="absolute inset-x-[7%] top-[14%] overflow-hidden rounded-[18px] bg-white shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)]">
        <div className="flex h-7 items-center gap-1.5 bg-[#ECEEF5] px-3" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
          <span className="ml-2 text-[11px] font-medium text-[#6b7286]">Supervisor console</span>
        </div>
        <div className="relative w-full" style={{ aspectRatio: "1000 / 760" }}>
          <Image src={s.img} alt={s.alt} fill sizes="(min-width: 768px) 420px, 86vw" className="object-cover object-top" priority />
        </div>
      </div>
    );
  }
  return (
    <div className="absolute left-1/2 top-[9%] h-[104%] w-auto -translate-x-1/2" style={{ aspectRatio: "390 / 844" }}>
      <div className="relative h-full w-full overflow-hidden rounded-[34px] border-[7px] border-[#14151c] bg-[#14151c] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)]">
        <Image src={s.img} alt={s.alt} fill sizes="(min-width: 768px) 260px, 60vw" className="object-cover object-top" priority />
      </div>
    </div>
  );
}

/** Step-by-step tour of FieldNote: one feature per slide. Swipe, use the arrow keys, or tap the dots. */
export function HelpTour() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [[i, dir], setPos] = useState<[number, number]>([0, 0]);
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;

  const go = useCallback((n: number) => setPos(([cur]) => (n < 0 || n >= SLIDES.length || n === cur ? [cur, 0] : [n, n > cur ? 1 : -1])), []);

  useEffect(() => {
    // Start on a slide from the link (/help#approvals), without needing a Suspense boundary for search params.
    const id = location.hash.slice(1);
    const n = SLIDES.findIndex((x) => x.id === id);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (n > 0) setPos([n, 0]);
  }, []);

  useEffect(() => {
    history.replaceState(null, "", `#${s.id}`);
  }, [s.id]);

  const close = useCallback(() => {
    if (history.length > 1 && document.referrer.startsWith(location.origin)) router.back();
    else router.push("/");
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, go, close]);

  const slideIn = reduce ? { opacity: 0 } : { opacity: 0, x: dir * 60 };
  const slideOut = reduce ? { opacity: 0 } : { opacity: 0, x: dir * -60 };

  return (
    <main className="fixed inset-0 flex flex-col bg-[#0E0F15] text-white">
      <div className="mx-auto flex h-full w-full max-w-[480px] flex-col">
        {/* Top bar */}
        <header className="flex shrink-0 items-center justify-between px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
          <button type="button" onClick={close} aria-label="Close the guide" className="grid h-11 w-11 place-items-center rounded-full text-white/85 transition hover:bg-white/10">
            <svg aria-hidden viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <LogoMark size={20} className="text-[#8AB4FF]" />
            How FieldNote works
          </div>
          <span className="w-11 text-right text-[13px] font-medium tabular-nums text-white/55" aria-live="polite">
            {i + 1}/{SLIDES.length}
          </span>
        </header>

        {/* Card with the device */}
        <div className="relative mx-3 min-h-0 flex-1">
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div
              key={s.id}
              initial={slideIn}
              animate={{ opacity: 1, x: 0 }}
              exit={slideOut}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
              drag={reduce ? false : "x"}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.25}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60 || info.velocity.x < -450) go(i + 1);
                else if (info.offset.x > 60 || info.velocity.x > 450) go(i - 1);
              }}
              className={cn("absolute inset-0 cursor-grab touch-pan-y overflow-hidden rounded-[30px] bg-gradient-to-br active:cursor-grabbing", s.tint)}
            >
              {/* Soft light, so the card isn't flat */}
              <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/25 blur-3xl" />
              <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-black/15 blur-3xl" />
              <span className="absolute left-4 top-4 z-10 rounded-full bg-white/20 px-3 py-1 text-[12px] font-semibold tracking-wide text-white backdrop-blur">
                {s.who}
              </span>
              <Device s={s} />
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Words */}
        <div className="shrink-0 px-6 pt-6 text-center">
          <AnimatePresence initial={false} mode="wait">
            <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22 }}>
              <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{s.title}</h1>
              <p className="mx-auto mt-2.5 min-h-[72px] max-w-[360px] text-[16px] leading-relaxed text-white/75">{s.body}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Dots */}
        <div className="flex shrink-0 justify-center gap-1.5 pb-4 pt-2" role="tablist" aria-label="Steps">
          {SLIDES.map((x, n) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={n === i}
              aria-label={`Step ${n + 1}: ${x.title}`}
              onClick={() => go(n)}
              className="grid h-6 place-items-center px-0.5"
            >
              <span className={cn("block h-[7px] rounded-full transition-all duration-300", n === i ? "w-5 bg-[#8AB4FF]" : "w-[7px] bg-white/25")} />
            </button>
          ))}
        </div>

        {/* Main button */}
        <div className="shrink-0 px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          {last ? (
            <button
              type="button"
              onClick={close}
              className="flex h-14 w-full items-center justify-center rounded-full bg-gradient-to-r from-[#5B8CFF] to-[#7A5AF0] text-[17px] font-semibold text-white shadow-[0_14px_30px_-12px_rgba(91,140,255,0.8)] transition active:scale-[0.99]"
            >
              Start using FieldNote
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go(i + 1)}
              className="flex h-14 w-full items-center justify-center rounded-full bg-gradient-to-r from-[#5B8CFF] to-[#7A5AF0] text-[17px] font-semibold text-white shadow-[0_14px_30px_-12px_rgba(91,140,255,0.8)] transition active:scale-[0.99]"
            >
              Next
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
