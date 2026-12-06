"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConnectivity } from "@/lib/offline/connectivity";
import { cn } from "@/lib/utils";
import { BottomGlow } from "./BottomGlow";

/**
 * Plain light page with a soft glow from the bottom edge. The job screen draws
 * its own voice-reactive glow, so the page stays plain there.
 */
export function Backdrop() {
  const path = usePathname() ?? "/";
  const conn = useConnectivity();
  if (path.startsWith("/i/")) return null;
  const onJob = /^\/job\/[^/]+$/.test(path);
  const technician = !path.startsWith("/supervisor");
  return (
    <>
      <div aria-hidden className={cn("no-print pointer-events-none fixed inset-0 -z-10", onJob ? "bg-[#0B0B10]" : "bg-[#F8F9FC]")} />
      {!onJob && (
        <BottomGlow tone={technician && !conn.online ? "offline" : "calm"} intensity={0.55} className="-z-10" />
      )}
    </>
  );
}

export function GlassCard({ className, children, strong }: { className?: string; children: React.ReactNode; strong?: boolean }) {
  return <div className={cn(strong ? "glass-strong" : "glass", "rounded-[28px]", className)}>{children}</div>;
}

/** 48 px frosted circle used for back, more, cancel and send. */
export function RoundButton({
  children,
  onClick,
  href,
  label,
  className,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const cls = cn(
    "glass-strong grid h-12 w-12 shrink-0 place-items-center rounded-full text-ink transition active:scale-95 disabled:opacity-40",
    className,
  );
  if (href)
    return (
      <Link href={href} aria-label={label} className={cls}>
        {children}
      </Link>
    );
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

export function TopBar({ left, center, right }: { left?: React.ReactNode; center?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="relative z-10 grid grid-cols-[48px_1fr_48px] items-center gap-2 pt-[max(env(safe-area-inset-top),14px)]">
      <div>{left}</div>
      <div className="flex min-w-0 justify-center">{center}</div>
      <div>{right}</div>
    </header>
  );
}

export function StatusPill({
  tone = "live",
  children,
  pulse,
}: {
  tone?: "live" | "idle" | "wait" | "offline" | "error" | "done";
  children: React.ReactNode;
  pulse?: boolean;
}) {
  const dot = {
    live: "bg-live",
    idle: "bg-muted/50",
    wait: "bg-[#F5A524]",
    offline: "bg-offline",
    error: "bg-danger",
    done: "bg-done",
  }[tone];
  const text = { live: "text-[#167A43]", idle: "text-muted", wait: "text-offline", offline: "text-offline", error: "text-danger", done: "text-done" }[tone];
  return (
    <span className={cn("glass-strong inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold", text)}>
      <span className={cn("h-2 w-2 rounded-full", dot, pulse && "live-dot")} />
      {children}
    </span>
  );
}

export function MonoLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("mono-label text-muted", className)}>{children}</p>;
}
