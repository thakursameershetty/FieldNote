"use client";

import { useEffect, useRef } from "react";

export type GlowTone = "live" | "offline" | "done" | "calm";

const TONES: Record<GlowTone, [string, string, string]> = {
  live: ["61,120,250", "124,108,255", "79,172,254"],
  calm: ["61,120,250", "124,108,255", "79,172,254"],
  offline: ["245,158,11", "251,146,60", "250,204,21"],
  done: ["34,197,94", "45,212,191", "74,222,128"],
};

/**
 * A soft, slowly moving glow rising from the bottom edge (Gemini Live style).
 * Plain radial gradients that only move with transform/opacity, so it stays
 * cheap on low-end phones. When `level` is given, one rAF loop writes the
 * swell straight to the DOM: no React re-render per frame.
 */
export function BottomGlow({
  tone = "live",
  level,
  intensity = 1,
  className = "z-0",
}: {
  tone?: GlowTone;
  level?: () => number;
  intensity?: number;
  /** Stacking layer, e.g. "-z-10" behind page content. */
  className?: string;
}) {
  const swell = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = swell.current;
    if (!el || !level) return;
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      const target = Math.min(1, Math.max(0, level()));
      // Fast attack, slow release, like a VU meter.
      smooth += (target - smooth) * (target > smooth ? 0.35 : 0.08);
      el.style.transform = `scaleY(${(1 + smooth * 0.9).toFixed(3)})`;
      el.style.opacity = (0.75 + smooth * 0.25).toFixed(3);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.style.transform = "";
      el.style.opacity = "";
    };
  }, [level]);

  const [a, b, c] = TONES[tone];
  const blob = (rgb: string, alpha: number) => `radial-gradient(50% 50% at 50% 50%, rgba(${rgb},${alpha}) 0%, rgba(${rgb},${alpha * 0.45}) 40%, rgba(${rgb},0) 100%)`;

  return (
    <div aria-hidden className={`no-print pointer-events-none fixed inset-x-0 bottom-0 h-[46vh] overflow-hidden ${className}`} style={{ opacity: intensity }}>
      <div ref={swell} className="absolute inset-0 origin-bottom opacity-75 will-change-transform">
        <div data-drift className="glow-a absolute -bottom-[45%] left-[-25%] h-[90%] w-[85%] rounded-full" style={{ background: blob(a, 0.7) }} />
        <div data-drift className="glow-b absolute -bottom-[50%] right-[-25%] h-[95%] w-[80%] rounded-full" style={{ background: blob(b, 0.62) }} />
        <div data-drift className="glow-c absolute -bottom-[60%] left-[15%] h-[80%] w-[70%] rounded-full" style={{ background: blob(c, 0.55) }} />
      </div>
    </div>
  );
}
