"use client";

import { haptic } from "@/lib/haptics";
import { MediaGrid } from "@/components/Media";
import { PlayGlyph } from "@/components/PlayGlyph";
import { useCallback, useEffect, useRef, useState } from "react";
import { MicIcon } from "@/components/icons/mic";
import { SparklesIcon } from "@/components/icons/sparkles";
import { Icon } from "@/components/Icon";
import { MicCapture } from "@/lib/live/audio";
import { broadcastTeam, isBroadcast } from "@/lib/broadcast";
import { langByCode } from "@/lib/languages";
import type { VoiceMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_SEC = 20;

/** 16 kHz mono PCM chunks → 8 kHz WAV (half the size; plenty for speech, fits one Firestore doc). */
function toWav8k(chunks: ArrayBuffer[]) {
  const total = chunks.reduce((s, c) => s + c.byteLength / 2, 0);
  const n = Math.floor(total / 2);
  const out = new Int16Array(n);
  let i = 0;
  let carry: number | null = null;
  for (const c of chunks) {
    const s = new Int16Array(c);
    for (let k = 0; k < s.length; k++) {
      if (carry === null) carry = s[k];
      else {
        if (i < n) out[i++] = (carry + s[k]) >> 1;
        carry = null;
      }
    }
  }
  const buf = new ArrayBuffer(44 + out.byteLength);
  const v = new DataView(buf);
  const str = (o: number, t: string) =>
    [...t].forEach((ch, j) => v.setUint8(o + j, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + out.byteLength, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, out.byteLength, true);
  new Int16Array(buf, 44).set(out);
  return new Blob([buf], { type: "audio/wav" });
}

/** Upload one recorded message; the server transcribes it and files the notes. */
export async function sendWalkie(opts: {
  from: "supervisor" | "technician";
  technicianId: string;
  jobId?: string;
  blob: Blob;
  durationSec: number;
  pin?: string | null;
}) {
  const f = new FormData();
  f.set("from", opts.from);
  f.set("technicianId", opts.technicianId);
  if (opts.jobId) f.set("jobId", opts.jobId);
  f.set("durationSec", String(opts.durationSec));
  f.set("idempotencyKey", crypto.randomUUID());
  f.set("audio", opts.blob, "message.wav");
  const res = await fetch("/api/messages", {
    method: "POST",
    body: f,
    headers: opts.pin ? { "x-supervisor-pin": opts.pin } : undefined,
  });
  const body = (await res.json()) as {
    ok?: boolean;
    message?: VoiceMessage;
    error?: string;
  };
  if (!res.ok || !body.ok || !body.message)
    throw new Error(body.error ?? "Could not send the message");
  return body.message;
}

/** A typed message: same path as a voice one (translated, notes filed), read aloud to the listener. */
export async function sendTyped(opts: {
  from: "supervisor" | "technician";
  technicianId: string;
  jobId?: string;
  text: string;
  pin?: string | null;
}) {
  const f = new FormData();
  f.set("from", opts.from);
  f.set("technicianId", opts.technicianId);
  if (opts.jobId) f.set("jobId", opts.jobId);
  f.set("idempotencyKey", crypto.randomUUID());
  f.set("text", opts.text);
  const res = await fetch("/api/messages", {
    method: "POST",
    body: f,
    headers: opts.pin ? { "x-supervisor-pin": opts.pin } : undefined,
  });
  const body = (await res.json()) as {
    ok?: boolean;
    message?: VoiceMessage;
    error?: string;
  };
  if (!res.ok || !body.ok || !body.message)
    throw new Error(body.error ?? "Could not send the message");
  return body.message;
}

type Phase = "idle" | "recording" | "sending";

export type WalkieOpts = {
  onRecorded: (blob: Blob, durationSec: number) => Promise<void>;
  /** Called when recording starts (e.g. to hold the live mic). */
  onStart?: () => void;
  /** Called when recording ends, sent or not. */
  onEnd?: () => void;
  disabled?: boolean;
  /** Longest message, in seconds (default 20). */
  maxSec?: number;
};

/**
 * The walkie-talkie gesture, for any element: hold to talk, let go to send. A quick tap
 * latches instead (tap again to send), which is easier with a mouse. Drag off while
 * holding to cancel. `ring` gets scaled with the voice level.
 */
export function useWalkie({
  onRecorded,
  onStart,
  onEnd,
  disabled,
  maxSec = MAX_SEC,
}: WalkieOpts) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [latched, setLatched] = useState(false);
  const [sec, setSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<{
    mic: MicCapture;
    chunks: ArrayBuffer[];
    started: number;
  } | null>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const downAt = useRef(0);

  const finish = useCallback(
    async (send: boolean) => {
      const r = rec.current;
      if (!r) return;
      rec.current = null;
      r.mic.stop();
      setLatched(false);
      onEnd?.();
      const dur = (Date.now() - r.started) / 1000;
      if (!send || dur < 0.7) {
        setPhase("idle");
        if (send) setError("Hold a little longer");
        haptic(send ? "warning" : "release");
        return;
      }
      haptic("release");
      setPhase("sending");
      try {
        await onRecorded(toWav8k(r.chunks), Math.min(dur, maxSec));
        haptic("success");
      } catch (e) {
        haptic("error");
        setError(e instanceof Error ? e.message : "Could not send");
      } finally {
        setPhase("idle");
      }
    },
    [onRecorded, onEnd, maxSec],
  );

  const begin = useCallback(async () => {
    if (rec.current || phase !== "idle") return;
    setError(null);
    const mic = new MicCapture();
    const r = { mic, chunks: [] as ArrayBuffer[], started: Date.now() };
    rec.current = r;
    setPhase("recording");
    haptic("press");
    setSec(0);
    onStart?.();
    try {
      await mic.start((pcm, rms) => {
        r.chunks.push(pcm.slice(0));
        if (ring.current)
          ring.current.style.transform = `scale(${(1 + Math.min(1, rms * 8) * 0.35).toFixed(3)})`;
      });
    } catch (e) {
      rec.current = null;
      setPhase("idle");
      onEnd?.();
      haptic("error");
      setError(e instanceof Error ? e.message : "Microphone unavailable");
    }
  }, [phase, onStart, onEnd]);

  // Timer and the length cap.
  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => {
      const s = rec.current ? (Date.now() - rec.current.started) / 1000 : 0;
      setSec(s);
      if (s >= maxSec) void finish(true);
    }, 200);
    return () => clearInterval(t);
  }, [phase, finish, maxSec]);

  // Never leave the mic open if the button goes away.
  useEffect(() => () => rec.current?.mic.stop(), []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(t);
  }, [error]);

  const recording = phase === "recording";
  const onPointerUp = () => {
    if (!rec.current || latched) return;
    if (Date.now() - downAt.current < 350) setLatched(true);
    else void finish(true);
  };
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (disabled || phase === "sending") return;
      e.preventDefault();
      if (latched) {
        void finish(true);
        return;
      }
      downAt.current = Date.now();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      void begin();
    },
    onPointerUp,
    onPointerCancel: () => {
      if (rec.current && !latched) void finish(false);
    },
    onLostPointerCapture: onPointerUp,
    onKeyDown: (e: React.KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) {
        e.preventDefault();
        if (recording) void finish(true);
        else {
          setLatched(true);
          void begin();
        }
      }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  return [
    {
      phase,
      recording,
      latched,
      sec,
      error,
      handlers,
      cancel: () => void finish(false),
    },
    ring,
  ] as const;
}

/** Status text while talking: "Release to send · 3s". */
export function walkieText(w: ReturnType<typeof useWalkie>[0], idle: string) {
  if (w.phase === "sending") return "Sending…";
  if (w.recording)
    return w.latched
      ? `Tap to send · ${Math.floor(w.sec)}s`
      : `Release to send · ${Math.floor(w.sec)}s`;
  return w.error ?? idle;
}

/** Walkie-talkie button. See useWalkie for the gesture. */
export function HoldToTalk({
  label,
  dark,
  size = "md",
  className,
  ...opts
}: WalkieOpts & {
  label: string;
  dark?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [w, ring] = useWalkie(opts);
  const { recording, error } = w;
  const dims = {
    sm: "h-10 px-3.5 text-[13px] gap-1.5",
    md: "h-12 px-5 text-[14px] gap-2",
    lg: "h-14 px-6 text-[15px] gap-2.5",
  }[size];

  return (
    <button
      type="button"
      disabled={opts.disabled || w.phase === "sending"}
      {...w.handlers}
      aria-label={recording ? "Recording: release or tap to send" : label}
      className={cn(
        "relative inline-flex select-none items-center justify-center rounded-full font-semibold transition [touch-action:none] [-webkit-touch-callout:none] disabled:opacity-60",
        dims,
        recording
          ? "bg-[#E5484D] text-white shadow-[0_10px_24px_-10px_rgba(229,72,77,0.8)]"
          : dark
            ? "bg-white/[0.1] text-white hover:bg-white/[0.14]"
            : "bg-signal text-white shadow-[0_10px_24px_-12px_rgba(51,112,247,0.8)]",
        error &&
          !recording &&
          (dark ? "text-amber-200" : "bg-offline text-white"),
        className,
      )}
    >
      <span className="relative grid place-items-center">
        {recording && (
          <span
            ref={ring}
            aria-hidden
            className="absolute h-7 w-7 rounded-full bg-white/30 transition-transform duration-75"
          />
        )}
        <Icon
          icon={MicIcon}
          size={size === "sm" ? 15 : 18}
          play={recording}
          className="relative"
        />
      </span>
      <span className="tabular whitespace-nowrap">{walkieText(w, label)}</span>
    </button>
  );
}

/**
 * Walkie audio playing out of the speaker. The live call listens to this so it can pause the
 * mic: otherwise the phone hears the supervisor's voice and transcribes it as the technician.
 */
const playbackListeners = new Set<(playing: boolean) => void>();
export function onWalkiePlayback(fn: (playing: boolean) => void) {
  playbackListeners.add(fn);
  return () => void playbackListeners.delete(fn);
}
const emitPlayback = (playing: boolean) =>
  playbackListeners.forEach((l) => l(playing));

const fmt = (s: number) =>
  `0:${String(Math.max(1, Math.round(s))).padStart(2, "0")}`;

/** Voice message bubble: play the real voice, read what was said, see what the AI filed. */
export function MessageBubble({
  m,
  mine,
  dark,
  showTo,
  toName,
  footer,
  autoPlay,
  translated: translatedProp,
  compact,
  listenLang,
}: {
  /**
   * The viewer's language. When the message was spoken in another one, show and play
   * its translation (text and a spoken version), with the original a tap away.
   */
  listenLang?: string;
  /** Smaller, for a busy card: no English gist, notes folded into one line. */
  compact?: boolean;
  /** Display translation of what was said; the original is one tap away. */
  translated?: string;
  m: VoiceMessage;
  /** Sent by the person looking at it (right-aligned). */
  mine: boolean;
  dark?: boolean;
  showTo?: boolean;
  toName?: string;
  footer?: React.ReactNode;
  autoPlay?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const tr =
    listenLang && m.lang !== listenLang
      ? m.translations?.[listenLang]
      : undefined;
  const translated = translatedProp ?? tr;
  // Play the translation read aloud, unless asked for the original (or the voice isn't available).
  const [originalVoice, setOriginalVoice] = useState(false);
  const [voiceFailed, setVoiceFailed] = useState(false);
  const typed = !!m.typed;
  // Typed: there is no recording; the listener hears it read in their language.
  const spoken = typed
    ? !!listenLang && !voiceFailed
    : !!tr && !originalVoice && !voiceFailed;
  const src = spoken
    ? `/api/messages/${m.id}/speak?lang=${listenLang}`
    : `/api/messages/${m.id}/audio`;
  const player = !typed || (spoken && !mine);
  const wantPlay = useRef(false);
  const [len, setLen] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showOriginal, setShowOriginal] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);

  useEffect(() => {
    if (!autoPlay) return;
    wantPlay.current = true;
    audio.current?.play().catch(() => undefined);
  }, [autoPlay]);

  // Switched voice (or fell back to the original): carry on playing if we were about to.
  useEffect(() => {
    if (wantPlay.current) audio.current?.play().catch(() => undefined);
  }, [src]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      wantPlay.current = true;
      void a.play().catch(() => undefined);
    } else {
      wantPlay.current = false;
      a.pause();
    }
  };

  const said = m.transcript || m.english;
  // A media message: what the AI saw, in the viewer's language when there is one.
  const seen = listenLang ? m.translations?.[listenLang] : undefined;
  // The English gist only helps when the message wasn't spoken in English.
  const showGist =
    !!m.english &&
    !!m.transcript &&
    (/[^\u0000-\u024F\u2000-\u206F\u20B9]/.test(m.transcript) ||
      (!!m.ask && m.english.trim() !== m.transcript.trim()));
  const broadcast = isBroadcast(m.technicianId);
  const toTeam = broadcast
    ? broadcastTeam(m.technicianId)
      ? `${broadcastTeam(m.technicianId)} team`
      : "Everyone"
    : "";

  return (
    <div
      className={cn(
        "flex max-w-[88%] flex-col gap-1.5",
        mine ? "items-end self-end" : "items-start self-start",
      )}
    >
      <p
        className={cn(
          "px-1 text-[11px] font-semibold",
          dark ? "text-white/45" : "text-muted",
        )}
      >
        {mine ? "You" : m.from === "supervisor" ? (m.fromName && m.fromName !== "Team lead" ? m.fromName : "Supervisor") : m.fromName}
        {showTo && ` → ${broadcast ? toTeam : (toName ?? "")}`}
        {!showTo && broadcast && ` → ${toTeam}`}
        {m.jobNumber ? ` · Job #${m.jobNumber}` : ""}
      </p>
      <div
        className={cn(
          "w-full rounded-[20px]",
          m.media?.length ? "p-1.5" : "px-3 py-2.5",
          mine ? "rounded-br-md" : "rounded-bl-md",
          dark
            ? mine
              ? "bg-signal text-white"
              : "border border-[#8AB4FF]/25 bg-[#8AB4FF]/[0.12] text-white"
            : mine
              ? "bg-signal text-white"
              : "bg-white text-ink shadow-[0_1px_2px_rgba(16,24,40,0.06)]",
        )}
      >
        {m.media?.length ? (
          <>
            <MediaGrid m={m} dark={dark} />
            {m.transcript && (
              <p className="mt-2 whitespace-pre-wrap break-words px-1.5 text-[15px] leading-snug">
                {m.transcript}
              </p>
            )}
            {!mine && (seen || m.english) && (
              <p
                lang={seen ? listenLang : "en"}
                className={cn(
                  "mt-2 flex gap-1.5 px-1.5 pb-1 text-[13px] leading-snug",
                  dark ? "text-white/70" : "text-ink/75",
                )}
              >
                <Icon
                  icon={SparklesIcon}
                  size={12}
                  className={cn(
                    "mt-[3px] shrink-0",
                    dark ? "text-[#8AB4FF]" : "text-signal",
                  )}
                />
                <span>{seen || m.english}</span>
              </p>
            )}
          </>
        ) : (
          <>
            {typed && (
              <p
                className={cn(
                  "px-0.5 text-[11px] font-semibold",
                  mine
                    ? "text-white/70"
                    : dark
                      ? "text-white/50"
                      : "text-muted",
                )}
              >
                Typed
              </p>
            )}
            {player && (
              <div className={cn("flex items-center gap-2.5", typed && "mt-1")}>
                <button
                  type="button"
                  onClick={toggle}
                  aria-label={playing ? "Pause" : "Play voice message"}
                  className={cn(
                    "grid h-9 w-9 shrink-0 place-items-center rounded-full transition active:scale-95",
                    mine
                      ? "bg-white/20 text-white"
                      : dark
                        ? "bg-[#8AB4FF] text-[#0B0B10]"
                        : "bg-signal text-white",
                  )}
                >
                  {playing ? (
                    <span aria-hidden className="flex gap-[3px]">
                      <span className="h-3.5 w-[3px] rounded-full bg-current" />
                      <span className="h-3.5 w-[3px] rounded-full bg-current" />
                    </span>
                  ) : (
                    <PlayGlyph size={16} />
                  )}
                </button>
                <div
                  className="flex h-9 min-w-[110px] flex-1 items-center gap-[3px]"
                  aria-hidden
                >
                  {BARS.map((h, i) => (
                    <span
                      key={i}
                      className={cn(
                        "w-[3px] rounded-full",
                        i / BARS.length <= progress
                          ? mine
                            ? "bg-white"
                            : dark
                              ? "bg-[#8AB4FF]"
                              : "bg-signal"
                          : mine
                            ? "bg-white/40"
                            : dark
                              ? "bg-white/25"
                              : "bg-ink/15",
                      )}
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
                <span
                  className={cn(
                    "tabular text-[12px]",
                    mine
                      ? "text-white/80"
                      : dark
                        ? "text-white/55"
                        : "text-muted",
                  )}
                >
                  {typed
                    ? len
                      ? fmt(len)
                      : "Listen"
                    : fmt(spoken && len ? len : m.durationSec)}
                </span>
                <audio
                  ref={audio}
                  src={src}
                  preload="none"
                  onLoadedMetadata={(e) =>
                    setLen(
                      Number.isFinite(e.currentTarget.duration)
                        ? e.currentTarget.duration
                        : null,
                    )
                  }
                  onError={() => {
                    // No translated voice (quota): play the real one instead.
                    if (spoken) setVoiceFailed(true);
                  }}
                  onPlay={() => {
                    setPlaying(true);
                    emitPlayback(true);
                  }}
                  onPause={() => {
                    setPlaying(false);
                    emitPlayback(false);
                  }}
                  onEnded={() => {
                    wantPlay.current = false;
                    setPlaying(false);
                    setProgress(0);
                    emitPlayback(false);
                  }}
                  onTimeUpdate={(e) => {
                    const a = e.currentTarget;
                    setProgress(a.duration ? a.currentTime / a.duration : 0);
                  }}
                />
              </div>
            )}
            {said && (
              <p
                className={cn(
                  typed && !player ? "mt-0.5" : "mt-2",
                  "whitespace-pre-wrap break-words px-0.5 leading-snug",
                  compact ? "text-[14px]" : "text-[15px]",
                  translated &&
                    translated.trim() !== said.trim() &&
                    "cursor-pointer",
                )}
                onClick={() => translated && setShowOriginal((o) => !o)}
              >
                {translated &&
                translated.trim() !== said.trim() &&
                !showOriginal
                  ? translated
                  : said}
                {translated &&
                  translated.trim() !== said.trim() &&
                  showOriginal && (
                    <span
                      className={cn(
                        "mt-1 block text-[11px] font-semibold",
                        mine
                          ? "text-white/65"
                          : dark
                            ? "text-white/45"
                            : "text-muted",
                      )}
                    >
                      Original
                    </span>
                  )}
              </p>
            )}
            {tr && !typed && (
              <p
                className={cn(
                  "mt-1.5 flex flex-wrap items-center gap-x-1.5 px-0.5 text-[11px] font-semibold",
                  mine
                    ? "text-white/70"
                    : dark
                      ? "text-white/50"
                      : "text-muted",
                )}
              >
                <span>
                  {voiceFailed
                    ? "Translated text · original voice"
                    : `In ${langByCode(listenLang!)?.name ?? listenLang}`}
                  {m.lang
                    ? ` · spoken in ${langByCode(m.lang)?.name ?? m.lang}`
                    : ""}
                </span>
                {!voiceFailed && (
                  <button
                    type="button"
                    onClick={() => {
                      setOriginalVoice((o) => !o);
                      setLen(null);
                    }}
                    className={cn(
                      "underline decoration-1 underline-offset-2",
                      mine
                        ? "text-white"
                        : dark
                          ? "text-[#8AB4FF]"
                          : "text-signal",
                    )}
                  >
                    {originalVoice
                      ? `Hear in ${langByCode(listenLang!)?.name ?? listenLang}`
                      : "Hear original"}
                  </button>
                )}
              </p>
            )}
            {showGist && !translated && !compact && (
              <p
                className={cn(
                  "mt-1 px-0.5 text-[13px] leading-snug",
                  mine
                    ? "text-white/75"
                    : dark
                      ? "text-white/55"
                      : "text-muted",
                )}
              >
                {m.english}
              </p>
            )}
          </>
        )}
      </div>
      {m.ask && (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold",
            dark
              ? "bg-[#8AB4FF]/15 text-[#8AB4FF]"
              : "bg-offline-bg text-offline",
          )}
        >
          <Icon icon={SparklesIcon} size={12} />
          {mine
            ? "FieldNote asked the supervisor for you"
            : "Asking you · reply by voice or text"}
        </span>
      )}
      {/* What FieldNote heard the supervisor decide, before it's confirmed. */}
      {m.suggestion && !m.decision && (
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[12px] font-semibold",
            dark ? "bg-white/[0.08] text-white/70" : "bg-mist text-muted",
          )}
        >
          Heard: {m.suggestion.intent === "approved" ? "approve" : "reject"} ·
          confirm on screen
        </span>
      )}
      {(m.notes.length > 0 || m.decision) && (
        <div
          className={cn(
            "flex flex-col gap-1",
            mine ? "items-end" : "items-start",
          )}
        >
          {m.decision && (
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-[12px] font-semibold",
                m.decision.status === "approved"
                  ? dark
                    ? "bg-[#21A861]/[0.16] text-[#5BE49B]"
                    : "bg-done-bg text-done"
                  : dark
                    ? "bg-red-500/15 text-red-300"
                    : "bg-danger-bg text-danger",
              )}
            >
              {m.decision.status === "approved"
                ? "✓ Approved by voice"
                : "✕ Rejected by voice"}
            </span>
          )}
          {m.notes.length > 0 && compact && !notesOpen && (
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold",
                dark
                  ? "bg-white/[0.06] text-white/70"
                  : "bg-pastel text-signal",
              )}
            >
              <Icon icon={SparklesIcon} size={12} /> {m.notes.length} note
              {m.notes.length > 1 ? "s" : ""} added to job
            </button>
          )}
          {m.notes.length > 0 && (!compact || notesOpen) && (
            <div
              className={cn(
                "max-w-full rounded-2xl px-3 py-2 text-[12px] leading-snug",
                dark
                  ? "bg-white/[0.06] text-white/75"
                  : "bg-pastel text-signal",
              )}
            >
              <p className="flex items-center gap-1.5 font-semibold">
                <Icon icon={SparklesIcon} size={12} /> Added to job
              </p>
              <ul className="mt-1 flex flex-col gap-0.5">
                {m.notes.map((n) => (
                  <li
                    key={n}
                    className={cn(
                      "pl-[18px]",
                      dark ? "text-white/70" : "text-ink/75",
                    )}
                  >
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {footer}
    </div>
  );
}

/** Recent messages with one technician, newest at the bottom. */
export function Thread({
  messages,
  viewer = "supervisor",
  empty = "No messages yet. Hold the button and talk.",
}: {
  messages: VoiceMessage[];
  viewer?: "supervisor" | "technician";
  empty?: string;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages.length]);
  if (!messages.length)
    return <p className="mt-4 text-[13px] text-muted">{empty}</p>;
  return (
    <div className="mt-4 flex max-h-[420px] flex-col gap-3 overflow-y-auto rounded-2xl bg-mist/60 p-3">
      {messages.slice(-8).map((m) => (
        <MessageBubble key={m.id} m={m} mine={m.from === viewer} />
      ))}
      <div ref={end} />
    </div>
  );
}

// A fixed, natural-looking waveform (the real audio plays; this is just the shape).
const BARS = [
  30, 55, 40, 70, 90, 60, 45, 80, 100, 65, 40, 75, 55, 85, 50, 35, 60, 45, 70,
  30,
];
