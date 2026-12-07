"use client";

import { Download, Presentation } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/Logo";

const LINKS = [
  { href: "#video", label: "Video" },
  { href: "#features", label: "Features" },
  { href: "#story", label: "How it works" },
  { href: "#models", label: "Gemini" },
  { href: "#try", label: "Try it" },
];

/** Floating glass header for the demo page. Slides away while scrolling down, comes back on scroll up. */
export function Nav({ pdf, pptx }: { pdf: string; pptx: string }) {
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last.current) < 6) return;
      setHidden(y > last.current && y > 140);
      last.current = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <motion.header
      initial={false}
      animate={{ y: hidden ? -90 : 0, opacity: hidden ? 0 : 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 38 }}
      className="fixed inset-x-0 top-3 z-50 px-3"
    >
      <nav
        aria-label="Demo page"
        className="mx-auto flex h-14 max-w-6xl items-center gap-2 rounded-full border border-ink/[0.08] bg-white/70 pl-4 pr-2 shadow-[0_12px_40px_-16px_rgba(15,15,23,0.35)] backdrop-blur-2xl backdrop-saturate-150"
      >
        <a href="#video" className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.02em] text-ink">
          <LogoMark size={22} />
          FieldNote
        </a>
        <div className="mx-auto hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-full px-3 py-1.5 text-[14px] font-medium text-ink/70 transition hover:bg-ink/[0.05] hover:text-ink">
              {l.label}
            </a>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1.5 md:ml-0">
          <a
            href={pptx}
            download
            title="Download the slide deck (PowerPoint)"
            className="hidden items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-medium text-ink/70 transition hover:bg-ink/[0.05] hover:text-ink sm:flex"
          >
            <Download className="h-4 w-4" aria-hidden /> PPTX
          </a>
          <a
            href={pdf}
            target="_blank"
            rel="noopener"
            className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-[14px] font-semibold text-white transition hover:bg-ink/85"
          >
            <Presentation className="h-4 w-4" aria-hidden /> Slide deck
          </a>
        </div>
      </nav>
    </motion.header>
  );
}
