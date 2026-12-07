"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Arrows } from "./Arrows";

const fmt = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

function Svg({ children, className = "h-5 w-5" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {children}
    </svg>
  );
}
const PlayIcon = ({ className }: { className?: string }) => (
  <Svg className={className}>
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" fill="currentColor" stroke="none" />
  </Svg>
);
const PauseIcon = () => (
  <Svg>
    <rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none" />
    <rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor" stroke="none" />
  </Svg>
);
const SoundIcon = ({ muted }: { muted: boolean }) => (
  <Svg>
    <path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z" fill="currentColor" />
    {muted ? (
      <>
        <path d="m22 9-6 6" />
        <path d="m16 9 6 6" />
      </>
    ) : (
      <>
        <path d="M16 9a5 5 0 0 1 0 6" />
        <path d="M19.4 18.4a9 9 0 0 0 0-12.8" />
      </>
    )}
  </Svg>
);
const FullIcon = ({ on }: { on: boolean }) => (
  <Svg>
    {on ? (
      <>
        <path d="M8 3v3a2 2 0 0 1-2 2H3" />
        <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
        <path d="M3 16h3a2 2 0 0 1 2 2v3" />
        <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
      </>
    ) : (
      <>
        <path d="M8 3H5a2 2 0 0 0-2 2v3" />
        <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
        <path d="M3 16v3a2 2 0 0 0 2 2h3" />
        <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
      </>
    )}
  </Svg>
);

const RATES = [1, 1.5, 2];

export type Chapter = { t: number; title: string };
/** Index of the chapter playing at second `s`. */
const chapterAt = (cs: Chapter[], s: number) => {
  let i = 0;
  while (i + 1 < cs.length && cs[i + 1].t <= s) i++;
  return i;
};

const btn = "grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition hover:bg-white/15 active:scale-95 focus-visible:outline-2 focus-visible:outline-white";

/** The demo video with FieldNote's own controls: play, time + scrubber, mute, full screen. */
export function VideoPlayer({
  src,
  title = "the demo",
  poster,
  rounded = "rounded-[24px]",
  fallback,
  posterFallback,
  label,
  speed = 1,
  chapters,
}: {
  src: string;
  title?: string;
  poster?: string;
  rounded?: string;
  /** Same file served by this app, used if the CDN can't be reached. */
  fallback?: string;
  posterFallback?: string;
  /** Text beside the big play button before the first play, e.g. "Watch the demo". */
  label?: string;
  /** Starting playback speed (one of 1, 1.5, 2). */
  speed?: number;
  /** Sections of the video, by start second; shown as segments on the scrubber. */
  chapters?: Chapter[];
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [cur, setCur] = useState(src);
  const [pic, setPic] = useState(poster);
  const fallBack = useCallback(() => {
    if (fallback) setCur((c) => (c === fallback ? c : fallback));
  }, [fallback]);
  useEffect(() => {
    // The error may have happened before hydration, when no handler was listening.
    const v = video.current;
    if (v && (v.error || v.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)) fallBack();
  }, [fallBack]);
  useEffect(() => {
    if (!poster || !posterFallback || poster === posterFallback) return;
    const img = new Image();
    img.onerror = () => setPic(posterFallback);
    img.src = poster;
  }, [poster, posterFallback]);
  const track = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(speed);
  useEffect(() => {
    // Metadata can load before hydration, so onLoadedMetadata may never see the starting speed.
    const v = video.current;
    if (v) { v.defaultPlaybackRate = rate; v.playbackRate = rate; }
  }, [rate, cur]);
  const [menu, setMenu] = useState(false);
  const speedBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    // Close the speed menu on a tap or click anywhere else.
    const away = (e: PointerEvent) => {
      if (!speedBox.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [menu]);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [drag, setDrag] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused || v.ended) void v.play();
    else v.pause();
  }, []);

  const seekTo = useCallback((s: number) => {
    const v = video.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration, s));
    setT(v.currentTime);
  }, []);

  const toggleFull = useCallback(() => {
    const el = wrap.current;
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el || !v) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (el.requestFullscreen) void el.requestFullscreen();
    else v.webkitEnterFullscreen?.(); // iPhone Safari
  }, []);

  const toggleMute = useCallback(() => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  }, []);
  const pickRate = (r: number) => {
    if (video.current) video.current.playbackRate = r;
    setRate(r);
    setMenu(false);
  };

  // Hide the bar while playing and the mouse is still.
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 2500);
  }, []);

  useEffect(() => {
    const v = video.current;
    if (v && v.readyState >= 1) setDur(v.duration);
    const onFs = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      clearTimeout(idleTimer.current);
    };
  }, []);

  const pctAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const v = video.current;
    if (!v) return;
    const k = e.key.toLowerCase();
    if (k === " " || k === "k") toggle();
    else if (k === "arrowright") seekTo(v.currentTime + 5);
    else if (k === "arrowleft") seekTo(v.currentTime - 5);
    else if (k === "m") toggleMute();
    else if (k === "f") toggleFull();
    else return;
    e.preventDefault();
    wake();
  };

  // The glass bar appears only once the video has been played; while playing it hides when the pointer rests.
  const shown = !playing || !idle || drag || menu;
  const bar = started && shown;
  const p = dur ? t / dur : 0; // times on screen are divided by the speed: watch time, not video time
  // Scrubber segments: one per chapter, or a single one.
  const segs = chapters?.length && dur ? chapters.map((c, i) => ({ ...c, end: i + 1 < chapters.length ? chapters[i + 1].t : dur })) : [{ t: 0, title: "", end: dur || 1 }];
  const total = dur || 1;
  const fillOf = (frac: number, a: number, b: number) => Math.max(0, Math.min(1, (frac * total - a) / (b - a))) * 100;
  const nowCh = chapters?.length ? chapters[chapterAt(chapters, t)].title : "";
  const hoverCh = chapters?.length && hover !== null ? chapters[chapterAt(chapters, hover * total)].title : "";

  return (
    <div
      ref={wrap}
      tabIndex={0}
      onKeyDown={onKey}
      onMouseMove={wake}
      onPointerDown={wake}
      onMouseLeave={() => playing && setIdle(true)}
      aria-label={`Video player: ${title}`}
      className={`group relative overflow-hidden bg-black outline-none ${full ? "flex flex-col justify-center" : rounded} ${shown ? "" : "cursor-none"}`}
    >
      <video
        ref={video}
        src={cur}
        poster={pic}
        onError={fallBack}
        playsInline
        preload="metadata"
        onClick={toggle}
        onPlay={() => {
          setPlaying(true);
          setStarted(true);
          wake();
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => !drag && setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDur(e.currentTarget.duration);
          e.currentTarget.playbackRate = rate; // keep the speed if the source falls back
        }}
        onDurationChange={(e) => setDur(e.currentTarget.duration)}
        onProgress={(e) => {
          const v = e.currentTarget;
          if (v.buffered.length && v.duration) setBuffered(v.buffered.end(v.buffered.length - 1) / v.duration);
        }}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        className={`block w-full bg-black ${full ? "h-full object-contain" : "aspect-video"}`}
      />

      {/* Big play button before it starts, and whenever it's paused */}
      {!playing && (
        <button
          type="button"
          onClick={toggle}
          aria-label={started ? "Play" : `Play ${title}`}
          className={`absolute inset-x-0 top-0 grid place-items-center bg-black/20 transition hover:bg-black/10 bottom-0`}
        >
          {label && !started ? (
            <span className="flex items-center gap-4 rounded-full bg-white/95 py-2.5 pl-2.5 pr-7 text-left text-ink shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)] backdrop-blur transition group-hover:scale-[1.03] md:gap-5 md:py-3 md:pl-3 md:pr-9">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-white md:h-20 md:w-20">
                <PlayIcon className="h-6 w-6 translate-x-[1px] md:h-8 md:w-8" />
              </span>
              <span className="text-[20px] font-semibold tracking-[-0.02em] md:text-[26px]">{label}</span>
            </span>
          ) : (
            <span className="grid h-20 w-20 place-items-center rounded-full bg-white/95 text-ink shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)] transition group-hover:scale-105">
              <PlayIcon className="h-8 w-8 translate-x-[1px]" />
            </span>
          )}
        </button>
      )}

      {/* The bar */}
      <div
        className={`absolute inset-x-2 bottom-2 rounded-[20px] border border-white/20 bg-black/25 px-1.5 py-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl backdrop-saturate-150 transition-all duration-300 md:inset-x-4 md:bottom-4 md:px-2.5 ${full ? "md:inset-x-8 md:bottom-8" : ""} ${bar ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"} ${started ? "" : "pointer-events-none"}`}
      >
        <div className="flex items-center gap-1 md:gap-2">
          <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} className={btn}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>

          <span className="w-11 shrink-0 text-right text-[13px] font-medium tabular-nums text-white">{fmt(t / rate)}</span>
          {nowCh && (
            <span aria-live="polite" className="hidden max-w-[200px] shrink-0 truncate text-[13px] font-medium text-white/80 lg:block">
              · <Arrows text={nowCh} />
            </span>
          )}

          <div
            ref={track}
            role="slider"
            tabIndex={0}
            aria-label="Seek"
            aria-valuemin={0}
            aria-valuemax={Math.round(dur)}
            aria-valuenow={Math.round(t)}
            aria-valuetext={`${fmt(t / rate)} of ${fmt(dur / rate)}${nowCh ? `, ${nowCh}` : ""}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag(true);
              const s = pctAt(e.clientX) * dur;
              setT(s);
              seekTo(s);
            }}
            onPointerMove={(e) => {
              setHover(pctAt(e.clientX));
              if (drag) {
                const s = pctAt(e.clientX) * dur;
                setT(s);
                seekTo(s);
              }
            }}
            onPointerUp={() => setDrag(false)}
            onPointerCancel={() => setDrag(false)}
            onPointerLeave={() => setHover(null)}
            className="group/track relative mx-2 flex h-8 flex-1 cursor-pointer touch-none items-center"
          >
            <div className="flex w-full gap-[3px]">
              {segs.map((g) => {
                const lit = hover !== null && g.title && hoverCh === g.title;
                return (
                  <div
                    key={g.t}
                    className={`relative overflow-hidden rounded-full bg-white/25 transition-[height] ${lit ? "h-[9px]" : "h-[5px] group-hover/track:h-[7px]"}`}
                    style={{ flexGrow: g.end - g.t, flexBasis: 0 }}
                  >
                    <div className="absolute inset-y-0 left-0 bg-white/35" style={{ width: `${fillOf(buffered, g.t, g.end)}%` }} />
                    <div className="absolute inset-y-0 left-0 bg-signal-soft" style={{ width: `${fillOf(p, g.t, g.end)}%` }} />
                  </div>
                );
              })}
            </div>
            <span
              className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md transition-transform ${drag ? "scale-110" : "scale-0 group-hover/track:scale-100"}`}
              style={{ left: `${p * 100}%` }}
            />
            {hover !== null && dur > 0 && (
              <span
                className={`pointer-events-none absolute -translate-x-1/2 whitespace-nowrap bg-black/80 text-white backdrop-blur ${hoverCh ? "-top-12 flex flex-col items-center rounded-[10px] px-2.5 py-1" : "-top-7 rounded-md px-1.5 py-0.5"}`}
                style={{ left: hoverCh ? `clamp(70px, ${hover * 100}%, calc(100% - 70px))` : `${hover * 100}%` }}
              >
                {hoverCh && <span className="text-[12px] font-semibold"><Arrows text={hoverCh} /></span>}
                <span className={`text-[12px] font-medium tabular-nums ${hoverCh ? "text-white/70" : ""}`}>{fmt((hover * dur) / rate)}</span>
              </span>
            )}
          </div>

          <span className="w-11 shrink-0 text-[13px] font-medium tabular-nums text-white/75" title={rate !== 1 ? `${fmt(dur)} at 1x` : undefined}>{fmt(dur / rate)}</span>

          <div
            ref={speedBox}
            className="relative shrink-0"
            onMouseEnter={() => setMenu(true)}
            onMouseLeave={() => setMenu(false)}
            onKeyDown={(e) => e.key === "Escape" && setMenu(false)}
          >
            <button
              type="button"
              onClick={() => setMenu(true)}
              aria-label={`Playback speed: ${rate}x`}
              aria-haspopup="menu"
              aria-expanded={menu}
              className="h-8 rounded-full px-2.5 text-[13px] font-semibold tabular-nums text-white transition hover:bg-white/15 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
            >
              {rate}x
            </button>
            {menu && (
              // pb-2 bridges the gap so the menu stays open while the pointer moves up to it
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 pb-2">
                <div
                  role="menu"
                  aria-label="Playback speed"
                  className="min-w-[96px] rounded-[16px] border border-white/20 bg-black/45 p-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)] backdrop-blur-2xl backdrop-saturate-150"
                >
                  {RATES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="menuitemradio"
                      aria-checked={r === rate}
                      onClick={() => pickRate(r)}
                      className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-1.5 text-left text-[13px] font-semibold tabular-nums text-white transition hover:bg-white/15 ${r === rate ? "bg-white/10" : ""}`}
                    >
                      {r}x
                      <span aria-hidden className={r === rate ? "opacity-100" : "opacity-0"}>✓</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} className={btn}>
            <SoundIcon muted={muted} />
          </button>
          <button type="button" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} className={btn}>
            <FullIcon on={full} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** A bouncing pill that asks to scroll, until the visitor reaches the story. */
export function ScrollPill() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const story = document.getElementById("story");
    const main = document.querySelector<HTMLVideoElement>("[data-main-video] video");
    const check = () => {
      const top = story ? story.getBoundingClientRect().top + window.scrollY : 600;
      // Stay out of the way of the player and anything else marked data-no-pill.
      const covers = (r?: DOMRect) => !!r && r.top < window.innerHeight - 20 && r.bottom > window.innerHeight - 90;
      const overPlayer =
        covers(main?.parentElement?.getBoundingClientRect()) ||
        [...document.querySelectorAll("[data-no-pill]")].some((el) => covers(el.getBoundingClientRect()));
      const playing = !!main && !main.paused;
      setShow(window.scrollY < top + window.innerHeight * 0.25 && !overPlayer && !playing);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const v = main;
    v?.addEventListener("play", check);
    v?.addEventListener("pause", check);
    return () => {
      v?.removeEventListener("play", check);
      v?.removeEventListener("pause", check);
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);
  const go = () => {
    const story = document.getElementById("story");
    if (!story) return;
    const top = story.getBoundingClientRect().top + window.scrollY;
    // Past the video: into the story, far enough that the morph starts.
    window.scrollTo({ top: window.scrollY + 40 < top ? top : top + window.innerHeight * 0.9, behavior: "smooth" });
  };
  return (
    <button
      type="button"
      onClick={go}
      aria-label="Scroll to see how FieldNote works"
      className={`fixed bottom-6 left-1/2 z-40 hidden -translate-x-1/2 whitespace-nowrap md:block transition-all duration-500 ${show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"}`}
    >
      <span className="fn-bounce flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-[14px] font-semibold text-white shadow-[0_16px_36px_-12px_rgba(15,15,23,0.55)]">
        Scroll to see how it works
        <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
      </span>
    </button>
  );
}
