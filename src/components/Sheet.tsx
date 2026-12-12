"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSyncExternalStore, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@/hooks/useScrollLock";
import { cn } from "@/lib/utils";

const noop = () => () => {};

/**
 * The one menu style used across the app: a bottom sheet with a grab handle,
 * a title, and rounded rows (icon tile · title/subtitle · trailing control).
 * `dark` for the call screen, light for the Today screen.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  aside,
  dark,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  aside?: React.ReactNode;
  dark?: boolean;
  label?: string;
  children: React.ReactNode;
}) {
  // Rendered at the page root, so a parent with a blur or transform (the sidebar) can't trap it.
  const client = useSyncExternalStore(noop, () => true, () => false);
  useScrollLock(open);
  const vv = useVisibleArea(open);
  if (!client) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="sheet"
          className={cn("fixed inset-x-0 top-0 z-40 flex h-dvh items-end overscroll-none", dark ? "bg-black/50" : "bg-ink/25")}
          // Sit exactly on the visible area: with the keyboard up (and in Android full screen,
          // where the page's own height is off), the sheet still reaches down to the keyboard.
          style={vv ? { top: vv.top, height: vv.height } : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label ?? (typeof title === "string" ? title : "Menu")}
            className={cn(
              "mx-auto flex max-h-[85%] w-full max-w-md flex-col rounded-t-[28px] p-5 pb-[max(calc(env(safe-area-inset-bottom)-26px),2px)] shadow-2xl",
              dark ? "bg-[#17171F] text-white" : "bg-white text-ink",
            )}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn("mx-auto mb-4 h-1.5 w-10 shrink-0 rounded-full", dark ? "bg-white/15" : "bg-ink/10")} />
            {(title || aside) && (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {title && <p className="text-[17px] font-semibold">{title}</p>}
                  {subtitle && <p className={cn("text-sm", dark ? "text-white/55" : "text-muted")}>{subtitle}</p>}
                </div>
                {aside}
              </div>
            )}
            {/* Bottom padding inside the scroller, and at the sides, so a button's shadow isn't clipped; the sheet's own padding is that much less. */}
            <div className="-mx-5 mt-2 flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-none px-5 pb-8 pt-1.5 [&>*]:shrink-0">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

type RowProps = {
  dark?: boolean;
  icon?: React.ReactNode;
  /** Colours for the icon tile, e.g. "bg-amber-400/15 text-amber-300". */
  iconClass?: string;
  title: React.ReactNode;
  sub?: React.ReactNode;
  trailing?: React.ReactNode;
  selected?: boolean;
  className?: string;
};

function RowBody({ dark, icon, iconClass, title, sub, trailing }: RowProps) {
  return (
    <>
      {icon && (
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", iconClass ?? (dark ? "bg-white/[0.08] text-white/70" : "bg-mist text-muted"))}>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-sm font-semibold">{title}</span>
        {sub && <span className={cn("block truncate text-xs", dark ? "text-white/50" : "text-muted")}>{sub}</span>}
      </span>
      {trailing}
    </>
  );
}

const rowClass = (dark?: boolean, selected?: boolean, sub?: boolean) =>
  cn(
    "flex w-full items-center gap-3 rounded-2xl px-3 transition",
    sub ? "min-h-16" : "min-h-14",
    dark
      ? selected
        ? "bg-[#8AB4FF]/[0.14] ring-1 ring-[#8AB4FF]/40"
        : "bg-white/[0.06] active:bg-white/[0.1]"
      : selected
        ? "bg-signal/[0.08] ring-1 ring-signal/30"
        : "bg-mist/70 active:bg-mist",
  );

/** A tappable row. */
export function SheetButton(p: RowProps & { onClick: () => void; role?: string; "aria-checked"?: boolean; "aria-expanded"?: boolean }) {
  return (
    <button type="button" role={p.role} aria-checked={p["aria-checked"]} aria-expanded={p["aria-expanded"]} onClick={p.onClick} className={cn(rowClass(p.dark, p.selected, !!p.sub), p.className)}>
      <RowBody {...p} />
    </button>
  );
}

/** A row that holds its own control (a switch): the whole row toggles it. */
export function SheetLabel(p: RowProps) {
  return (
    <label className={cn(rowClass(p.dark, p.selected, !!p.sub), "cursor-pointer", p.className)}>
      <RowBody {...p} />
    </label>
  );
}

export function SheetLink(p: RowProps & { href: string }) {
  return (
    <Link href={p.href} className={cn(rowClass(p.dark, p.selected, !!p.sub), p.className)}>
      <RowBody {...p} />
    </Link>
  );
}

/** Radio dot for a chosen row. */
export function RadioDot({ on, dark }: { on: boolean; dark?: boolean }) {
  return (
    <span
      className={cn(
        "grid h-5 w-5 shrink-0 place-items-center rounded-full",
        on ? (dark ? "bg-[#8AB4FF] text-[#0B0B10]" : "bg-signal text-white") : dark ? "border-[1.5px] border-white/25" : "border-[1.5px] border-ink/20",
      )}
    >
      {on && (
        <svg aria-hidden width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </span>
  );
}

/** The part of the screen you can actually see (above the keyboard), while a sheet is open. */
function useVisibleArea(on: boolean) {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = typeof window !== "undefined" ? window.visualViewport : null;
    if (!on || !v) return;
    const update = () => setArea({ top: v.offsetTop, height: v.height });
    update();
    v.addEventListener("resize", update);
    v.addEventListener("scroll", update);
    return () => {
      v.removeEventListener("resize", update);
      v.removeEventListener("scroll", update);
    };
  }, [on]);
  return on ? area : null;
}
