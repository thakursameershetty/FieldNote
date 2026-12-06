"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons/check";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";

/**
 * iOS-style switch. A real <input type="checkbox" role="switch"> stays underneath
 * (visually hidden) so labels, keyboard and screen readers keep working.
 */
export function Switch({
  checked,
  onChange,
  tone = "signal",
  dark,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  tone?: "signal" | "offline" | "done";
  dark?: boolean;
  /** Accessible name when the switch is not inside a <label>. */
  label?: string;
}) {
  const on = { signal: "bg-signal", offline: "bg-[#E8930C]", done: "bg-done" }[tone];
  return (
    <span className="relative inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0"
      />
      <span
        aria-hidden
        className={cn(
          "flex h-[30px] w-[50px] items-center rounded-full p-[3px] transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-signal/60 peer-focus-visible:ring-offset-2",
          checked ? on : dark ? "bg-white/[0.16]" : "bg-ink/[0.12]",
          dark ? "peer-focus-visible:ring-offset-[#17171F]" : "",
        )}
      >
        <motion.span
          className="h-6 w-6 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)]"
          animate={{ x: checked ? 20 : 0 }}
          transition={{ type: "spring", stiffness: 600, damping: 34 }}
        />
      </span>
    </span>
  );
}

/** Round tick box in the app's style, for forms (native checkbox kept underneath). */
export function TickBox({
  checked,
  onChange,
  children,
  dark,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children?: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer select-none items-center gap-2.5 text-sm", className)}>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0" />
        <span
          aria-hidden
          className={cn(
            "grid h-6 w-6 place-items-center rounded-full transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-signal/60 peer-focus-visible:ring-offset-2",
            checked ? "bg-signal text-white" : dark ? "border-[1.5px] border-white/30" : "border-[1.5px] border-ink/20 bg-white/70",
          )}
        >
          {checked && <Icon icon={CheckIcon} size={14} play />}
        </span>
      </span>
      {children}
    </label>
  );
}
