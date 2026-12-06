"use client";

import { type MotionValue, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useRef, useState } from "react";

type Item = { label: string; href: string; tile: string; icon: React.ReactNode };

const X_PATH = "m236 0h46l-101 115 118 156h-92.6l-72.5-94.8-83 94.8h-46l107-123-113-148h94.9l65.5 86.6zm-16.1 244h25.5l-165-218h-27.4z";
const THREADS_PATH =
  "M141.537 88.9883C140.71 88.5919 139.87 88.2104 139.019 87.8451C137.537 60.5382 122.616 44.905 97.5619 44.745C97.4484 44.7443 97.3355 44.7443 97.222 44.7443C82.2364 44.7443 69.7731 51.1409 62.102 62.7807L75.881 72.2328C81.6116 63.5383 90.6052 61.6848 97.2286 61.6848C97.3051 61.6848 97.3819 61.6848 97.4576 61.6855C105.707 61.7381 111.932 64.1366 115.961 68.814C118.893 72.2193 120.854 76.925 121.825 82.8638C114.511 81.6207 106.601 81.2385 98.145 81.7233C74.3247 83.0954 59.0111 96.9879 60.0396 116.292C60.5615 126.084 65.4397 134.508 73.775 140.011C80.8224 144.663 89.899 146.938 99.3323 146.423C111.79 145.74 121.563 140.987 128.381 132.296C133.559 125.696 136.834 117.143 138.28 106.366C144.217 109.949 148.617 114.664 151.047 120.332C155.179 129.967 155.42 145.8 142.501 158.708C131.182 170.016 117.576 174.908 97.0135 175.059C74.2042 174.89 56.9538 167.575 45.7381 153.317C35.2355 139.966 29.8077 120.682 29.6052 96C29.8077 71.3178 35.2355 52.0336 45.7381 38.6827C56.9538 24.4249 74.2039 17.11 97.0132 16.9405C119.988 17.1113 137.539 24.4614 149.184 38.788C154.894 45.8136 159.199 54.6488 162.037 64.9503L178.184 60.6422C174.744 47.9622 169.331 37.0357 161.965 27.974C147.036 9.60668 125.202 0.195148 97.0695 0H96.9569C68.8816 0.19447 47.2921 9.6418 32.7883 28.0793C19.8819 44.4864 13.2244 67.3157 13.0007 95.9325L13 96L13.0007 96.0675C13.2244 124.684 19.8819 147.514 32.7883 163.921C47.2921 182.358 68.8816 191.806 96.9569 192H97.0695C122.03 191.827 139.624 185.292 154.118 170.811C173.081 151.866 172.51 128.119 166.26 113.541C161.776 103.087 153.227 94.5962 141.537 88.9883ZM98.4405 129.507C88.0005 130.095 77.1544 125.409 76.6196 115.372C76.2232 107.93 81.9158 99.626 99.0812 98.6368C101.047 98.5234 102.976 98.468 104.871 98.468C111.106 98.468 116.939 99.0737 122.242 100.233C120.264 124.935 108.662 128.946 98.4405 129.507Z";
const IN_PATH =
  "M62,62 L51.315625,62 L51.315625,43.8021149 C51.315625,38.8127542 49.4197917,36.0245323 45.4707031,36.0245323 C41.1746094,36.0245323 38.9300781,38.9261103 38.9300781,43.8021149 L38.9300781,62 L28.6333333,62 L28.6333333,27.3333333 L38.9300781,27.3333333 L38.9300781,32.0029283 C38.9300781,32.0029283 42.0260417,26.2742151 49.3825521,26.2742151 C56.7356771,26.2742151 62,30.7644705 62,40.051212 L62,62 Z M16.349349,22.7940133 C12.8420573,22.7940133 10,19.9296567 10,16.3970067 C10,12.8643566 12.8420573,10 16.349349,10 C19.8566406,10 22.6970052,12.8643566 22.6970052,16.3970067 C22.6970052,19.9296567 19.8566406,22.7940133 16.349349,22.7940133 Z M11.0325521,62 L21.769401,62 L21.769401,27.3333333 L11.0325521,27.3333333 L11.0325521,62 Z";

// eslint-disable-next-line @next/next/no-img-element
const full = (src: string) => <img src={src} alt="" draggable={false} className="h-full w-full object-cover" />;
const ITEMS: Item[] = [
  { label: "Portfolio", href: "https://thakursameershetty.com", tile: "bg-[#0a0a0a]", icon: full("/dock/portfolio.png") },
  { label: "X", href: "https://x.com/ThakurSameer25", tile: "bg-black", icon: <svg viewBox="0 0 300 271" fill="currentColor" className="h-[42%] w-[42%]"><path d={X_PATH} /></svg> },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/thakur-sameer-shetty-tammana/", tile: "bg-[#007EBB]", icon: <svg viewBox="0 0 72 72" fill="currentColor" className="h-[78%] w-[78%]"><path d={IN_PATH} /></svg> },
  { label: "Instagram", href: "https://www.instagram.com/thakur.sameer.shetty/", tile: "bg-transparent", icon: full("/dock/instagram.png") },
  { label: "Threads", href: "https://www.threads.com/@thakur.sameer.shetty", tile: "bg-black", icon: <svg viewBox="0 0 192 192" fill="currentColor" className="h-[54%] w-[54%]"><path d={THREADS_PATH} /></svg> },
];

function Tile({ item, mouseX, divider }: { item: Item; mouseX: MotionValue<number>; divider?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [hover, setHover] = useState(false);
  const dist = useTransform(mouseX, (x) => {
    const r = ref.current?.getBoundingClientRect();
    return r ? x - (r.left + r.width / 2) : Infinity;
  });
  const size = useSpring(useTransform(dist, [-160, 0, 160], [52, 84, 52]), { stiffness: 380, damping: 26, mass: 0.2 });
  return (
    <>
      {divider && <span aria-hidden className="mx-1 h-10 w-px self-center bg-ink/15" />}
      <motion.a
        ref={ref}
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={item.label}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        style={{ width: size, height: size }}
        className={`relative grid shrink-0 place-items-center overflow-visible rounded-[24%] text-white shadow-[0_8px_18px_-8px_rgba(15,15,23,0.55),inset_0_1px_0_rgba(255,255,255,0.25)] outline-none focus-visible:ring-2 focus-visible:ring-signal ${item.tile}`}
      >
        <span className="grid h-full w-full place-items-center overflow-hidden rounded-[inherit]">{item.icon}</span>
        <motion.span
          initial={false}
          animate={{ opacity: hover ? 1 : 0, y: hover ? 0 : 6 }}
          className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-ink/[0.08] bg-white/90 px-2.5 py-1 text-[12px] font-medium text-ink shadow-sm backdrop-blur"
        >
          {item.label}
        </motion.span>
        <span aria-hidden className="absolute -bottom-2 h-1 w-1 rounded-full bg-ink/40" />
      </motion.a>
    </>
  );
}

/** macOS-style dock with the maker's links; icons grow under the pointer. */
export function Dock() {
  const mouseX = useMotionValue(Infinity);
  return (
    <section aria-label="About the maker" className="mt-20 flex flex-col items-center pb-6">
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">Made by</p>
      <p className="mt-1 text-center text-[20px] font-semibold tracking-[-0.02em] text-ink">Thakur Sameer Shetty Tammana</p>
      <p className="mt-0.5 text-[14px] text-muted">Team Cookie · Build with Google Gemini</p>
      <div
        onMouseMove={(e) => mouseX.set(e.clientX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className="mt-24 flex h-[76px] items-end gap-3 rounded-[26px] border border-white/60 bg-white/45 px-3 pb-3 shadow-[0_20px_50px_-20px_rgba(15,15,23,0.45)] backdrop-blur-2xl backdrop-saturate-150"
      >
        {ITEMS.map((it, i) => (
          <Tile key={it.label} item={it} mouseX={mouseX} divider={i === 1} />
        ))}
      </div>
    </section>
  );
}
