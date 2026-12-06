"use client";

import { haptic } from "@/lib/haptics";
import { PlayGlyph } from "@/components/PlayGlyph";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { Icon } from "@/components/Icon";
import { useLangPref } from "@/hooks/useLangPref";
import { useScrollLock } from "@/hooks/useScrollLock";
import { LANGUAGES, langByCode, variantsFor, variantsOf } from "@/lib/languages";
import { VOICES, type Voice } from "@/lib/voices";
import { cn } from "@/lib/utils";

/** A small, cheap stand-in for the orb: the voice's colours as a glossy sphere (no WebGL). */
export function VoiceSwatch({ voice, size = 40, className }: { voice: Voice; size?: number; className?: string }) {
  const c = voice.colors;
  return (
    <span
      aria-hidden
      className={cn("relative inline-block shrink-0 overflow-hidden rounded-full", className)}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(120% 90% at 30% 80%, ${c[5]} 0%, transparent 55%), radial-gradient(90% 70% at 75% 70%, ${c[0]} 0%, transparent 60%), radial-gradient(60% 40% at 50% 62%, ${c[3]} 0%, transparent 70%), #0b0b10`,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,0.35), 0 6px 18px -8px ${c[5]}`,
      }}
    >
      <span className="absolute inset-0 rounded-full bg-[radial-gradient(60%_40%_at_35%_20%,rgba(255,255,255,0.35),transparent_70%)]" />
    </span>
  );
}

type Play = { id: string; state: "loading" | "playing" } | null;

/**
 * Full-screen voice chooser. Each voice has a play button that speaks a random
 * FieldNote line in that voice; tapping a row makes it the voice for every call.
 */
export function VoicePicker({ open, current, onChoose, onClose }: { open: boolean; current: string; onChoose: (id: string) => void; onClose: () => void }) {
  useScrollLock(open);
  const [play, setPlay] = useState<Play>(null);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const lastLine = useRef(-1);
  const [codes, setCodes] = useLangPref();
  const tabs = variantsFor(codes);
  const [picked, setLang] = useState("te");
  // A turned-off language falls back to the first tab.
  const lang = tabs.find((t) => t.id === picked) ?? tabs[0];
  const [langsOpen, setLangsOpen] = useState(false);

  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setPlay(null);
  };

  // Stop any preview when the screen closes.
  useEffect(() => {
    if (!open) {
      audio.current?.pause();
      audio.current = null;
    }
  }, [open]);

  const preview = async (id: string) => {
    if (play?.id === id) return stop();
    stop();
    setError(null);
    setPlay({ id, state: "loading" });
    // A random line in the chosen language, not the same one twice in a row.
    const n = lang.lines.length;
    let i = Math.floor(Math.random() * n);
    if (i === lastLine.current && n > 1) i = (i + 1) % n;
    lastLine.current = i;
    try {
      const res = await fetch(`/api/voice-preview?voice=${id}&lang=${lang.id}&i=${i}&v=4`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Preview unavailable");
      const url = URL.createObjectURL(await res.blob());
      const a = new Audio(url);
      audio.current = a;
      a.onended = () => {
        URL.revokeObjectURL(url);
        if (audio.current === a) setPlay(null);
      };
      await a.play();
      if (audio.current === a) setPlay({ id, state: "playing" });
    } catch (e) {
      setPlay(null);
      haptic("error");
      setError(e instanceof Error ? e.message : "Preview unavailable");
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="voices"
          role="dialog"
          aria-modal="true"
          aria-label="Choose voice"
          className="fixed inset-0 z-[60] flex flex-col bg-[#0B0B10] text-white"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 420, damping: 38 }}
        >
          <header className="mx-auto flex w-full max-w-md items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
            <button
              type="button"
              onClick={() => {
                stop();
                onClose();
              }}
              aria-label="Back"
              className="grid h-11 w-11 place-items-center rounded-full transition hover:bg-white/10 active:bg-white/15"
            >
              <Icon icon={ArrowLeftIcon} size={22} />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-[19px] font-semibold tracking-[-0.02em]">Choose voice</h2>
              <p className="text-[13px] text-white/50">FieldNote uses this one voice on every call.</p>
            </div>
          </header>

          <div className="mx-auto w-full max-w-md px-4 pb-3">
            <p className="mb-1.5 px-1 text-[12px] font-semibold text-white/45">Play a sample in</p>
            <div className="flex items-center gap-1.5">
              <div role="radiogroup" aria-label="Preview language" className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-full bg-white/[0.06] p-1">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={lang.id === t.id}
                    onClick={() => {
                      stop();
                      setLang(t.id);
                    }}
                    className={cn(
                      "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold transition",
                      lang.id === t.id ? "bg-white text-[#0B0B10]" : "text-white/70 hover:text-white",
                    )}
                  >
                    {t.tab}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  stop();
                  setLangsOpen(true);
                }}
                aria-label="Add or remove languages"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white transition hover:bg-white/10 active:scale-95"
              >
                <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
          </div>

          {error && <p className="mx-auto w-full max-w-md px-5 pb-2 text-[13px] text-amber-300">{error}</p>}

          <ul className="mx-auto w-full max-w-md flex-1 overflow-y-auto px-3 pb-[max(env(safe-area-inset-bottom),20px)]">
            {VOICES.map((voice) => {
              const on = voice.id === current;
              const p = play?.id === voice.id ? play.state : null;
              return (
                <li key={voice.id}>
                  <div className={cn("flex items-center gap-3 rounded-2xl px-2 py-2 transition", on ? "bg-white/[0.08]" : "hover:bg-white/[0.04]")}>
                    <button type="button" onClick={() => onChoose(voice.id)} aria-pressed={on} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left">
                      <VoiceSwatch voice={voice} size={44} className={cn(p === "playing" && "animate-pulse")} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[16px] font-semibold">{voice.name}</span>
                          {on && <span className="rounded-full bg-[#8AB4FF] px-2 py-0.5 text-[10px] font-bold text-[#0B0B10]">CURRENT</span>}
                        </span>
                        <span className="block text-[13px] text-white/50">
                          {voice.gender === "female" ? "Female" : "Male"} · {voice.style}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {codes.map((c) => (
                            <span key={c} className="rounded-full bg-white/[0.07] px-1.5 py-[1px] text-[10px] font-medium text-white/60">
                              {langByCode(c)?.name}
                            </span>
                          ))}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void preview(voice.id)}
                      aria-label={p ? `Stop ${voice.name} preview` : `Play ${voice.name}`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full transition active:scale-95"
                      style={{ background: p ? voice.colors[5] : "rgba(255,255,255,0.1)" }}
                    >
                      {p === "loading" ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      ) : p === "playing" ? (
                        <span aria-hidden className="h-3.5 w-3.5 rounded-[3px] bg-white" />
                      ) : (
                        <PlayGlyph size={17} />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <LanguageSheet open={langsOpen} codes={codes} onChange={setCodes} onClose={() => setLangsOpen(false)} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Pick the languages this technician works in. Each one turns on both of its
 * forms: its own script and the mixed English-letters form (Telugu → తెలుగు + Tenglish).
 */
function LanguageSheet({ open, codes, onChange, onClose }: { open: boolean; codes: string[]; onChange: (c: string[]) => void; onClose: () => void }) {
  const toggle = (code: string) => {
    if (codes.includes(code)) {
      if (codes.length > 1) onChange(codes.filter((c) => c !== code));
    } else onChange([...codes, code]);
  };
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="scrim" className="absolute inset-0 z-10 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            key="sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Languages"
            className="absolute inset-x-0 bottom-0 z-20 mx-auto flex max-h-[88%] w-full max-w-md flex-col rounded-t-[28px] bg-[#17171F] pb-[max(env(safe-area-inset-bottom),16px)]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-white/20" />
            <div className="flex items-start gap-3 px-5 pb-3 pt-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-[18px] font-semibold tracking-[-0.02em]">Languages</h3>
                <p className="text-[13px] text-white/50">Pick every language you work in. Each one adds its own script and the mixed English-letters form.</p>
              </div>
              <button type="button" onClick={onClose} className="h-9 shrink-0 rounded-full bg-white px-4 text-[14px] font-semibold text-[#0B0B10] active:scale-95">
                Done
              </button>
            </div>

            <div className="px-5 pb-3">
              <p className="mb-1.5 text-[12px] font-semibold text-white/45">Now on</p>
              <div className="flex flex-wrap gap-1.5">
                {variantsFor(codes).map((v) => (
                  <span key={v.id} className="rounded-full bg-[#8AB4FF]/15 px-2.5 py-1 text-[12px] font-semibold text-[#8AB4FF]">
                    {v.tab}
                  </span>
                ))}
              </div>
            </div>

            <ul className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-1">
              {LANGUAGES.map((l) => {
                const on = codes.includes(l.code);
                const last = on && codes.length === 1;
                return (
                  <li key={l.code}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-disabled={last}
                      onClick={() => toggle(l.code)}
                      className={cn(
                        "flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition",
                        on ? "bg-[#8AB4FF]/[0.14] ring-1 ring-[#8AB4FF]/40" : "bg-white/[0.06] active:bg-white/[0.1]",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="text-[16px] font-semibold">{l.native}</span>
                          {l.native !== l.name && <span className="text-[13px] text-white/50">{l.name}</span>}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {variantsOf(l).map((v) => (
                            <span
                              key={v.id}
                              className={cn("rounded-full px-1.5 py-[1px] text-[10px] font-medium", on ? "bg-[#8AB4FF]/15 text-[#8AB4FF]" : "bg-white/[0.07] text-white/55")}
                            >
                              {v.id === l.code && l.mixed ? `Native ${l.name}` : v.label}
                            </span>
                          ))}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "grid h-6 w-6 shrink-0 place-items-center rounded-[8px] transition",
                          on ? "bg-[#8AB4FF] text-[#0B0B10]" : "border-[1.5px] border-white/25",
                          last && "opacity-60",
                        )}
                      >
                        {on && (
                          <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
