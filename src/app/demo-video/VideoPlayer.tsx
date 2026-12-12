"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

/** Circular arrow with "10" inside: back (counter-clockwise) or forward. */
const SkipIcon = ({ forward }: { forward?: boolean }) => (
  <svg aria-hidden viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <g transform={forward ? "translate(24 0) scale(-1 1)" : undefined}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3.5 3.5v4.2h4.2" />
    </g>
    <text x="12" y="14.9" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="currentColor" stroke="none" fontFamily="inherit">10</text>
  </svg>
);

const RATES = [1, 1.5, 2];
/** Finest speed step on the slider. */
const RATE_STEP = 0.05;
/** "1.15x", not "1.1500000000000001x". */
const rateLabel = (r: number) => `${+r.toFixed(2)}x`;
const SKIP = 10; // seconds of watch time: the clock on screen moves by 10 at any speed

export type Chapter = { t: number; title: string };
/** Index of the chapter playing at second `s`. */
const chapterAt = (cs: Chapter[], s: number) => {
  let i = 0;
  while (i + 1 < cs.length && cs[i + 1].t <= s) i++;
  return i;
};

const btn = "grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition hover:bg-white/15 active:scale-95 focus-visible:outline-2 focus-visible:outline-white";
const skipBtn = `${btn.replace("grid ", "")} hidden sm:grid`; // room for them from tablet width up; arrow keys work everywhere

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
  rates = RATES,
  minRate = 0.5,
  maxRate,
  chapters,
  globalKeys,
}: {
  src: string;
  title?: string;
  poster?: string;
  rounded?: string;
  /** Other copies of the same file, tried in order if the source can't be loaded. */
  fallback?: string | string[];
  posterFallback?: string | string[];
  /** Text beside the big play button before the first play, e.g. "Watch the demo". */
  label?: string;
  /** Starting playback speed (one of rates). */
  speed?: number;
  /** Speeds offered in the menu. A video already sped up in the edit offers gentler ones. */
  rates?: number[];
  /** The slider's range under the presets (the top defaults to the fastest preset). */
  minRate?: number;
  maxRate?: number;
  /** Sections of the video, by start second; shown as segments on the scrubber. */
  chapters?: Chapter[];
  /** Space, F, M, J/K/L and the arrows control this player from anywhere on the page. */
  globalKeys?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [cur, setCur] = useState(src);
  const [pic, setPic] = useState(poster);
  // The source, then each copy to try in turn (CDN, GitHub, this app).
  const chainKey = JSON.stringify([src, fallback ?? []]);
  const chain = useMemo(() => [src, ...[fallback ?? []].flat()], [chainKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const fallBack = useCallback(() => {
    setCur((c) => {
      const i = chain.indexOf(c);
      return i >= 0 && i < chain.length - 1 ? chain[i + 1] : c;
    });
  }, [chain]);
  useEffect(() => {
    // The error may have happened before hydration, when no handler was listening.
    const v = video.current;
    if (v && (v.error || v.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)) fallBack();
  }, [fallBack]);
  const posterKey = JSON.stringify([poster, posterFallback ?? []]);
  useEffect(() => {
    if (!poster) return;
    // Try each copy of the poster until one loads.
    const list = [poster, ...[posterFallback ?? []].flat()];
    let cancelled = false;
    const tryAt = (i: number) => {
      if (cancelled || i >= list.length) return;
      const img = new Image();
      img.onload = () => !cancelled && i > 0 && setPic(list[i]);
      img.onerror = () => tryAt(i + 1);
      img.src = list[i];
    };
    tryAt(0);
    return () => {
      cancelled = true;
    };
  }, [posterKey]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const topRate = maxRate ?? Math.max(...rates);
  const setSpeed = (r: number) => {
    const v = Math.min(topRate, Math.max(minRate, Math.round(r / RATE_STEP) * RATE_STEP));
    if (video.current) video.current.playbackRate = v;
    setRate(v);
  };
  const pickRate = (r: number) => {
    setSpeed(r);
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

  const onKey = (e: React.KeyboardEvent | KeyboardEvent) => {
    const v = video.current;
    if (!v) return;
    // The speed slider uses the arrows itself.
    if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    // YouTube's keys: < slower, > faster, one slider step at a time.
    if (k === "<" || k === ">") {
      setSpeed(rate + (k === ">" ? RATE_STEP : -RATE_STEP));
      return;
    }
    if (k === " " || k === "k") {
      // Started from far down the page: bring the player into view first.
      const r = wrap.current?.getBoundingClientRect();
      if (v.paused && r && (r.bottom < 80 || r.top > window.innerHeight - 80)) wrap.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toggle();
    }
    else if (k === "arrowright" || k === "l") seekTo(v.currentTime + SKIP * rate);
    else if (k === "arrowleft" || k === "j") seekTo(v.currentTime - SKIP * rate);
    else if (k === "m") toggleMute();
    else if (k === "f") toggleFull();
    else return;
    e.preventDefault();
    wake();
  };

  // Page-wide keys for the main player: work wherever the pointer is, except while typing,
  // with a modifier held, inside another player (it handles its own keys), or on a control reached with Tab.
  const keyRef = useRef(onKey);
  useEffect(() => {
    keyRef.current = onKey;
  });
  useEffect(() => {
    if (!globalKeys) return;
    const onWin = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.repeat && e.key === " ")) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable='true'], [role='menu']")) return;
      if (el && el !== document.body && el.matches(":focus-visible") && el.closest("a, button, [role='slider']")) return;
      keyRef.current(e);
    };
    window.addEventListener("keydown", onWin);
    return () => window.removeEventListener("keydown", onWin);
  }, [globalKeys]);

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
          onClick={() => {
            toggle();
            wrap.current?.focus({ preventScroll: true }); // this button unmounts on play; keep keys with this player
          }}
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
          <button type="button" onClick={() => seekTo((video.current?.currentTime ?? 0) - SKIP * rate)} aria-label={`Back ${SKIP} seconds`} title={`Back ${SKIP}s (←)`} className={skipBtn}>
            <SkipIcon />
          </button>
          <button type="button" onClick={() => seekTo((video.current?.currentTime ?? 0) + SKIP * rate)} aria-label={`Forward ${SKIP} seconds`} title={`Forward ${SKIP}s (→)`} className={skipBtn}>
            <SkipIcon forward />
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
              aria-label={`Playback speed: ${rateLabel(rate)}`}
              aria-haspopup="menu"
              aria-expanded={menu}
              className="h-8 rounded-full px-2.5 text-[13px] font-semibold tabular-nums text-white transition hover:bg-white/15 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
            >
              {rateLabel(rate)}
            </button>
            {menu && (
              // pb-2 bridges the gap so the menu stays open while the pointer moves up to it
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 pb-2">
                <div
                  role="menu"
                  aria-label="Playback speed"
                  className="w-[184px] rounded-[16px] border border-white/20 bg-black/45 p-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)] backdrop-blur-2xl backdrop-saturate-150"
                >
                  {rates.map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="menuitemradio"
                      aria-checked={Math.abs(r - rate) < 1e-6}
                      onClick={() => pickRate(r)}
                      className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-1.5 text-left text-[13px] font-semibold tabular-nums text-white transition hover:bg-white/15 ${Math.abs(r - rate) < 1e-6 ? "bg-white/10" : ""}`}
                    >
                      {rateLabel(r)}
                      <span aria-hidden className={Math.abs(r - rate) < 1e-6 ? "opacity-100" : "opacity-0"}>✓</span>
                    </button>
                  ))}
                  {/* Any speed in between, in small steps. Stays open while dragging. */}
                  <div className="mt-1 border-t border-white/15 px-3 pb-2 pt-2.5">
                    <div className="flex items-center justify-between text-[12px] font-semibold tabular-nums text-white/70">
                      <span>Custom</span>
                      <span className="text-white">{rateLabel(rate)}</span>
                    </div>
                    <input
                      type="range"
                      min={minRate}
                      max={topRate}
                      step={RATE_STEP}
                      value={rate}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      aria-label="Custom playback speed"
                      aria-valuetext={rateLabel(rate)}
                      className="mt-2 h-1.5 w-full cursor-pointer accent-white"
                    />
                    <div className="mt-1 flex justify-between text-[11px] tabular-nums text-white/50">
                      <span>{rateLabel(minRate)}</span>
                      <span>{rateLabel(topRate)}</span>
                    </div>
                  </div>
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
