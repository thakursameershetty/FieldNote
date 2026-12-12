"use client";

import { useState } from "react";
import { DecisionPrompt, type PendingDecision } from "@/components/DecisionPrompt";
import { Icon } from "@/components/Icon";
import { LogoMark } from "@/components/Logo";
import { MenuIcon } from "@/components/icons/menu";
import { MicIcon } from "@/components/icons/mic";
import { SparklesIcon } from "@/components/icons/sparkles";
import { RotateCCWIcon } from "@/components/icons/rotate-ccw";
import { Sheet, SheetButton, SheetLink } from "@/components/Sheet";
import { sendWalkie, useWalkie, walkieText, sendTyped } from "@/components/Walkie";
import { cn } from "@/lib/utils";
import { langByCode } from "@/lib/languages";
import { AutoApproveRow } from "./auto-approve";
import { LanguageSheet, useSupervisorLang } from "./lang";
import { LocationSheet, locationLabel, useLocations } from "./location";
import { pinHeaders, usePin } from "./pin";
import { isBroadcast } from "@/lib/broadcast";
import { SoundsRow } from "@/components/SoundsSwitch";
import { UsageMenuRow, UsageSheetFor } from "./usage";

export function useResetDemo() {
  const pin = usePin();
  const [resetting, setResetting] = useState(false);
  const reset = async () => {
    if (!confirm("Reset the demo data? Field test runs are kept.")) return;
    setResetting(true);
    await fetch("/api/demo/reset", { method: "POST", headers: pinHeaders(pin) });
    setResetting(false);
    location.reload();
  };
  return { reset, resetting };
}

/** Page padding: clears the phone tab bar; wider on desktop next to the sidebar. */
export function Page({ children, className, wide }: { children: React.ReactNode; className?: string; wide?: boolean }) {
  return (
    <main
      className={cn(
        "mx-auto flex flex-col px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-5 md:px-10 md:pb-12 md:pt-9",
        wide ? "max-w-6xl" : "max-w-3xl",
        className,
      )}
    >
      {children}
    </main>
  );
}

/**
 * Page title. On phones it also holds the menu (technician view, reset), which
 * live in the sidebar on desktop.
 */
export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
  const [lang] = useSupervisorLang();
  const { location, locations } = useLocations();
  const { reset, resetting } = useResetDemo();
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        {/* Phones: the location you're looking at, one tap to change (the sidebar has it on desktop). */}
        {locations.length > 1 && (
          <button
            type="button"
            onClick={() => setLocOpen(true)}
            className="mb-2 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-semibold text-ink shadow-[0_1px_2px_rgba(16,24,40,0.06)] md:hidden"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden />
            {locationLabel(location)}
            <span className="text-muted" aria-hidden>
              ▾
            </span>
          </button>
        )}
        <h1 className="text-[32px] font-semibold leading-none tracking-[-0.045em] md:text-[34px]">{title}</h1>
        {sub && <p className="mt-2 text-sm text-muted">{sub}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-label="Menu"
          className="grid h-11 w-11 place-items-center rounded-full border border-ink/[0.06] bg-white text-ink/70 md:hidden"
        >
          <Icon icon={MenuIcon} size={18} />
        </button>
      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title={
          <span className="inline-flex items-center gap-2">
            <LogoMark size={20} className="text-signal" />
            FieldNote
          </span>
        }
        subtitle={`Supervisor · ${locationLabel(location)}`} label="Menu">
        <SheetButton
          icon={<span className="text-[15px] font-bold">{location === "all" ? "★" : location.slice(0, 1)}</span>}
          iconClass="bg-pastel text-signal"
          title={`Location: ${locationLabel(location)}`}
          sub="Chats, jobs, the team space and analytics follow it"
          onClick={() => {
            setMenu(false);
            setLocOpen(true);
          }}
        />
        <SheetButton
          icon={<span className="text-[15px] font-bold">{langByCode(lang)?.short ?? "అ"}</span>}
          iconClass="bg-pastel text-signal"
          title={`Your language: ${langByCode(lang)?.name ?? lang}`}
          sub="Technicians' voice notes reach you in it, whatever they speak"
          onClick={() => {
            setMenu(false);
            setLangOpen(true);
          }}
        />
        <SoundsRow />
        <AutoApproveRow />
        <UsageMenuRow
          onClick={() => {
            setMenu(false);
            setUsageOpen(true);
          }}
        />
        <SheetLink href="/help#walkie" icon={<Icon icon={SparklesIcon} size={17} />} iconClass="bg-pastel text-signal" title="How FieldNote works" sub="A step-by-step guide to every feature" />
        <SheetLink href="/" icon={<Icon icon={MicIcon} size={17} />} iconClass="bg-pastel text-signal" title="Technician view" sub="See what Ravi sees on his phone" />
        <SheetButton
          icon={<Icon icon={RotateCCWIcon} size={17} play={resetting} />}
          title={resetting ? "Resetting…" : "Reset demo"}
          sub="Back to the morning's jobs. Field test runs are kept."
          onClick={() => void reset()}
        />
      </Sheet>
      <LanguageSheet open={langOpen} onClose={() => setLangOpen(false)} />
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} />
      <UsageSheetFor open={usageOpen} onClose={() => setUsageOpen(false)} />
    </div>
  );
}

// A few calm two-stop gradients, one per person (stable by id).
const TONES = [
  "from-[#5B8CFF] to-[#3370F7]",
  "from-[#FF9A62] to-[#F06A2B]",
  "from-[#2FD3A8] to-[#00A884]",
  "from-[#B08CFF] to-[#7A5AF0]",
  "from-[#FF8FB8] to-[#E2558C]",
];
/** Broadcasts (everyone, or everyone at one location) are always black with a star; people get a colour of their own. */
export const toneFor = (id: string) => (isBroadcast(id) ? "from-[#2E3448] to-[#0F0F17]" : TONES[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % TONES.length]);

export function Avatar({ id, name, size = 48, className }: { id: string; name: string; size?: number; className?: string }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full bg-gradient-to-b font-semibold text-white", toneFor(id), className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {isBroadcast(id) ? "★" : name.slice(0, 1)}
    </span>
  );
}

export type TalkTarget = { id: string; name: string; jobId?: string };

/**
 * Talking to the team from anywhere: send a walkie message, and if it sounded like a
 * decision on a pending request, ask before the bill changes.
 */
export function useTalk(onSent?: () => void | Promise<unknown>) {
  const pin = usePin();
  const [prompt, setPrompt] = useState<PendingDecision | null>(null);
  const [deciding, setDeciding] = useState(false);

  const send = (to: TalkTarget) => async (blob: Blob, durationSec: number) => {
    const m = await sendWalkie({ from: "supervisor", technicianId: to.id, jobId: to.jobId, blob, durationSec, pin });
    await onSent?.();
    if (m.suggestion) setPrompt({ message: m, label: `${to.name}${m.jobNumber ? ` · Job #${m.jobNumber}` : ""}` });
  };

  const sendText = (to: TalkTarget) => async (text: string) => {
    const m = await sendTyped({ from: "supervisor", technicianId: to.id, jobId: to.jobId, text, pin });
    await onSent?.();
    if (m.suggestion) setPrompt({ message: m, label: `${to.name}${m.jobNumber ? ` · Job #${m.jobNumber}` : ""}` });
  };

  const decide = async (approvalId: string, decision: "approved" | "rejected") => {
    setDeciding(true);
    await fetch(`/api/approvals/${approvalId}`, { method: "POST", headers: pinHeaders(pin), body: JSON.stringify({ decision }) });
    await onSent?.();
    setDeciding(false);
    setPrompt(null);
  };

  const confirm = <DecisionPrompt pending={prompt} busy={deciding} onClose={() => setPrompt(null)} onDecide={decide} />;
  return { send, sendText, decide, deciding, confirm };
}

/**
 * A person as a walkie-talkie: hold their face to talk to them, let go to send
 * (a tap latches; tap again to send). Like a story bubble, with a ring when
 * they have something new for you.
 */
export function TalkAvatar({
  target,
  sub,
  size = 64,
  fresh,
  speaking,
  onRecorded,
  className,
}: {
  target: TalkTarget;
  sub?: React.ReactNode;
  size?: number;
  /** They sent something you haven't answered: coloured ring. */
  fresh?: boolean;
  /** They spoke in the last minute: animated bars. */
  speaking?: boolean;
  onRecorded: (blob: Blob, durationSec: number) => Promise<void>;
  className?: string;
}) {
  const [w, ring] = useWalkie({ onRecorded });
  const busy = w.phase !== "idle";
  const status = busy || w.error ? walkieText(w, "") : null;
  return (
    <div className={cn("flex w-[76px] shrink-0 flex-col items-center gap-1.5", className)}>
      <button
        type="button"
        {...w.handlers}
        disabled={w.phase === "sending"}
        aria-label={w.recording ? `Recording for ${target.name}: release or tap to send` : `Hold to talk to ${target.name}`}
        className="relative grid select-none place-items-center rounded-full [touch-action:none] [-webkit-touch-callout:none]"
        style={{ width: size + 8, height: size + 8 }}
      >
        {/* Ring: story-style when fresh, red and breathing with the voice while recording. */}
        <span
          aria-hidden
          className={cn(
            "absolute inset-0 rounded-full",
            w.recording ? "bg-[#E5484D]" : fresh ? "bg-gradient-to-tr from-[#3370F7] via-[#7A5AF0] to-[#2FD3A8]" : "bg-ink/[0.08]",
          )}
        />
        <span aria-hidden className="absolute inset-[2.5px] rounded-full bg-white" />
        {w.recording && <span ref={ring} aria-hidden className="absolute inset-0 rounded-full bg-[#E5484D]/20 transition-transform duration-75" />}
        <Avatar id={target.id} name={target.name} size={size} className={cn("relative transition-transform", w.recording && "scale-95", w.phase === "sending" && "opacity-60")} />
        {w.recording && (
          <span aria-hidden className="absolute -bottom-0.5 left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full border-2 border-white bg-[#E5484D] text-white">
            <Icon icon={MicIcon} size={12} play />
          </span>
        )}
        {speaking && !busy && (
          <span aria-hidden className="absolute -bottom-0.5 left-1/2 flex h-5 -translate-x-1/2 items-end gap-[2px] rounded-full border-2 border-white bg-signal px-1.5 pb-[3px]">
            {[0, 1, 2].map((i) => (
              <span key={i} className="eq-bar w-[2px] rounded-full bg-white" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </span>
        )}
      </button>
      <p className="w-full truncate text-center text-[12px] font-semibold leading-tight">{target.name}</p>
      <p className={cn("-mt-1 w-full truncate text-center text-[11px] leading-tight", status ? (w.error ? "text-offline" : "text-[#E5484D]") : "text-muted")}>{status ?? sub}</p>
    </div>
  );
}
