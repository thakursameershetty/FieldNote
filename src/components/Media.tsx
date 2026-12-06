"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { SendIcon } from "@/components/icons/send";
import { XIcon } from "@/components/icons/x";
import { Sheet } from "@/components/Sheet";
import { useScrollLock } from "@/hooks/useScrollLock";
import { prepareMedia, sendMedia, type PreparedMedia } from "@/lib/client-media";
import { haptic } from "@/lib/haptics";
import type { MessageMedia, VoiceMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX = 6;
// Server memory is small: same cap as the server's MAX_VIDEO_BYTES.
const MAX_VIDEO_BYTES = 15_000_000;
const noop = () => () => {};

const clock = (s?: number) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

export function CameraGlyph({ size = 24 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function VideoGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </svg>
  );
}

export function PhotosGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </svg>
  );
}

/**
 * The technician's "show the supervisor" sheet: take photos or short videos (or pick them),
 * up to six, add a note if needed, send. The work goes on; the supervisor can talk back.
 */
export function MediaSheet({
  open,
  onClose,
  technicianId,
  jobId,
  onSent,
  supervisorName,
}: {
  open: boolean;
  onClose: () => void;
  technicianId?: string;
  jobId?: string;
  onSent: (m: VoiceMessage) => void;
  /** Their name once set, else "supervisor". */
  supervisorName?: string | null;
}) {
  const sup = supervisorName || "supervisor";
  const [items, setItems] = useState<PreparedMedia[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const photoIn = useRef<HTMLInputElement>(null);
  const videoIn = useRef<HTMLInputElement>(null);
  const pickIn = useRef<HTMLInputElement>(null);

  const room = MAX - items.length - preparing;
  const sending = progress !== null;

  const reset = () => {
    items.forEach((i) => i.preview && URL.revokeObjectURL(i.preview));
    setItems([]);
    setCaption("");
    setProgress(null);
    setError(null);
    key.current = crypto.randomUUID();
  };

  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setError(null);
    const picked = [...list].filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
    const files = picked.filter((f) => !(f.type.startsWith("video/") && f.size > MAX_VIDEO_BYTES));
    const take = files.slice(0, Math.max(0, room));
    if (files.length < picked.length) {
      haptic("error");
      setError("That video is too big (15 MB max). Record about 10 seconds.");
    } else if (files.length > take.length) setError(`Up to ${MAX} at a time`);
    setPreparing((p) => p + take.length);
    for (const f of take) {
      const it = await prepareMedia(f);
      setPreparing((p) => p - 1);
      setItems((cur) => (cur.length < MAX ? [...cur, it] : cur));
    }
  };

  const remove = (k: string) =>
    setItems((cur) => {
      const it = cur.find((i) => i.key === k);
      if (it?.preview) URL.revokeObjectURL(it.preview);
      return cur.filter((i) => i.key !== k);
    });

  const send = async () => {
    if (!technicianId || !items.length || sending) return;
    setError(null);
    setProgress(0);
    try {
      const r = await sendMedia({ technicianId, jobId, caption, items, idempotencyKey: key.current }, setProgress);
      haptic("success");
      onSent(r.message as VoiceMessage);
      reset();
      onClose();
    } catch (e) {
      haptic("error");
      setProgress(null);
      setError(e instanceof Error ? e.message : "Could not send");
    }
  };

  const photos = items.filter((i) => i.kind === "photo").length;
  const videos = items.length - photos;
  const what = [photos && `${photos} photo${photos > 1 ? "s" : ""}`, videos && `${videos} video${videos > 1 ? "s" : ""}`].filter(Boolean).join(" + ");

  const sourceClass =
    "flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.06] text-[13px] font-semibold text-white transition active:scale-[0.97] disabled:opacity-40";
  const full = room <= 0 || sending;

  return (
    <Sheet
      open={open}
      onClose={() => !sending && onClose()}
      dark
      label={`Show ${supervisorName || "the supervisor"}`}
      title={`Show ${supervisorName || "the supervisor"}`}
      subtitle={`Photos or short videos, up to ${MAX}. Carry on working; they can talk back.`}
    >
      <div className="flex flex-col gap-3 pb-1">
        <div className="grid grid-cols-3 gap-2">
          <button type="button" disabled={full} onClick={() => photoIn.current?.click()} className={sourceClass}>
            <CameraGlyph size={22} /> Photo
          </button>
          <button type="button" disabled={full} onClick={() => videoIn.current?.click()} className={sourceClass}>
            <VideoGlyph size={22} /> Video
          </button>
          <button type="button" disabled={full} onClick={() => pickIn.current?.click()} className={sourceClass}>
            <PhotosGlyph size={22} /> Gallery
          </button>
        </div>
        <input ref={photoIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void add(e.target.files).finally(() => (e.target.value = ""))} />
        <input ref={videoIn} type="file" accept="video/*" capture="environment" hidden onChange={(e) => void add(e.target.files).finally(() => (e.target.value = ""))} />
        <input ref={pickIn} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => void add(e.target.files).finally(() => (e.target.value = ""))} />

        {(items.length > 0 || preparing > 0) && (
          <div className="grid grid-cols-3 gap-2">
            {items.map((it) => (
              <div key={it.key} className="relative aspect-square overflow-hidden rounded-2xl bg-white/[0.06]">
                {it.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.preview} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-white/50">
                    <VideoGlyph size={26} />
                  </span>
                )}
                {it.kind === "video" && (
                  <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    <VideoGlyph size={12} /> {clock(it.durationSec)}
                  </span>
                )}
                {!sending && (
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() => remove(it.key)}
                    className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white"
                  >
                    <Icon icon={XIcon} size={14} />
                  </button>
                )}
              </div>
            ))}
            {Array.from({ length: preparing }, (_, i) => (
              <div key={`p${i}`} className="aspect-square animate-pulse rounded-2xl bg-white/[0.08]" />
            ))}
          </div>
        )}

        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          disabled={sending}
          maxLength={300}
          placeholder="Add a note (optional)"
          className="h-12 rounded-2xl border border-white/10 bg-white/[0.06] px-4 text-[15px] text-white outline-none placeholder:text-white/40 focus:border-white/25"
        />

        {error && <p className="text-[13px] text-red-300">{error}</p>}

        <button
          type="button"
          disabled={!items.length || preparing > 0 || sending || !technicianId}
          onClick={() => void send()}
          className="relative flex h-14 items-center justify-center gap-2 overflow-hidden rounded-full bg-white font-semibold text-[#0B0B10] transition active:scale-[0.98] disabled:opacity-40"
        >
          {sending && <span aria-hidden className="absolute inset-y-0 left-0 bg-[#8AB4FF]/50 transition-[width]" style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />}
          <span className="relative flex items-center gap-2">
            <Icon icon={SendIcon} size={17} play={sending} />
            {sending
              ? progress! >= 0.999
                ? "Sending…"
                : `Sending… ${Math.round(progress! * 100)}%`
              : items.length
                ? `Send ${what} to ${sup}`
                : `Send to ${sup}`}
          </span>
        </button>
      </div>
    </Sheet>
  );
}

const src = (id: string, m: MessageMedia, poster = false) => `/api/messages/${id}/media/${m.n}${poster ? "?poster=1" : ""}`;

/** The photos and videos in a chat bubble: a tidy grid, tap one to see it full screen. */
export function MediaGrid({ m, dark }: { m: VoiceMessage; dark?: boolean }) {
  const media = m.media ?? [];
  const [at, setAt] = useState<number | null>(null);
  const cols = media.length === 1 ? "grid-cols-1" : media.length === 2 || media.length === 4 ? "grid-cols-2" : "grid-cols-3";
  return (
    <>
      <div className={cn("grid gap-1", cols)}>
        {media.map((x, i) => (
          <button
            key={x.n}
            type="button"
            onClick={() => setAt(i)}
            aria-label={x.kind === "video" ? "Play video" : "Open photo"}
            className={cn(
              "relative overflow-hidden rounded-xl",
              media.length === 1 ? "aspect-[4/3] w-full sm:w-[280px]" : "aspect-square",
              dark ? "bg-white/[0.06]" : "bg-mist",
            )}
          >
            {x.kind === "photo" || x.poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src(m.id, x, x.kind === "video")} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <video src={src(m.id, x)} muted playsInline preload="metadata" className="h-full w-full object-cover" />
            )}
            {x.kind === "video" && (
              <>
                <span className="absolute inset-0 grid place-items-center">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
                    </svg>
                  </span>
                </span>
                {x.durationSec ? (
                  <span className="absolute bottom-1 right-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">{clock(x.durationSec)}</span>
                ) : null}
              </>
            )}
          </button>
        ))}
      </div>
      <Lightbox m={m} at={at} onAt={setAt} />
    </>
  );
}

/** Full screen: swipe or use the arrows between items; videos play with sound. */
function Lightbox({ m, at, onAt }: { m: VoiceMessage; at: number | null; onAt: (i: number | null) => void }) {
  const client = useSyncExternalStore(noop, () => true, () => false);
  const media = m.media ?? [];
  const open = at !== null;
  useScrollLock(open);
  const startX = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onAt(null);
      if (e.key === "ArrowRight") onAt(Math.min(media.length - 1, (at ?? 0) + 1));
      if (e.key === "ArrowLeft") onAt(Math.max(0, (at ?? 0) - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, at, media.length, onAt]);

  if (!client) return null;
  const x = at !== null ? media[at] : undefined;
  return createPortal(
    <AnimatePresence>
      {open && x && (
        <motion.div
          key="lightbox"
          role="dialog"
          aria-modal
          aria-label={`${m.fromName}'s ${x.kind}`}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onPointerDown={(e) => (startX.current = e.clientX)}
          onPointerUp={(e) => {
            if (startX.current === null) return;
            const dx = e.clientX - startX.current;
            startX.current = null;
            if (dx < -50 && at! < media.length - 1) onAt(at! + 1);
            if (dx > 50 && at! > 0) onAt(at! - 1);
          }}
        >
          <div className="flex items-center justify-between px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
            <p className="text-[14px] font-semibold">
              {m.fromName}
              {m.jobNumber ? <span className="font-normal text-white/60"> · Job #{m.jobNumber}</span> : null}
              {media.length > 1 && <span className="font-normal text-white/60"> · {at! + 1} of {media.length}</span>}
            </p>
            <button type="button" aria-label="Close" onClick={() => onAt(null)} className="grid h-10 w-10 place-items-center rounded-full bg-white/10">
              <Icon icon={XIcon} size={18} />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
            {x.kind === "photo" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={x.n} src={src(m.id, x)} alt="" className="max-h-full max-w-full select-none object-contain" draggable={false} />
            ) : (
              <video key={x.n} src={src(m.id, x)} poster={x.poster ? src(m.id, x, true) : undefined} controls autoPlay playsInline className="max-h-full max-w-full" />
            )}
            {at! > 0 && (
              <button type="button" aria-label="Previous" onClick={() => onAt(at! - 1)} className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 md:grid">
                ‹
              </button>
            )}
            {at! < media.length - 1 && (
              <button type="button" aria-label="Next" onClick={() => onAt(at! + 1)} className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 md:grid">
                ›
              </button>
            )}
          </div>
          {media.length > 1 && (
            <div className="no-scrollbar flex justify-center gap-1.5 overflow-x-auto px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
              {media.map((y, i) => (
                <button
                  key={y.n}
                  type="button"
                  aria-label={`Item ${i + 1}`}
                  onClick={() => onAt(i)}
                  className={cn("h-12 w-12 shrink-0 overflow-hidden rounded-lg ring-2 transition", i === at ? "ring-white" : "opacity-50 ring-transparent")}
                >
                  {y.kind === "photo" || y.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src(m.id, y, y.kind === "video")} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="grid h-full w-full place-items-center bg-white/10">
                      <VideoGlyph size={16} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
