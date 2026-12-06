"use client";

import type { ForwardRefExoticComponent, HTMLAttributes, RefAttributes } from "react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Every lucide-animated icon exposes this handle. */
export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

export type AnimatedIconComponent = ForwardRefExoticComponent<
  HTMLAttributes<HTMLSpanElement> & { size?: number } & RefAttributes<AnimatedIconHandle>
>;

/**
 * Wraps a lucide-animated icon so it also animates where there is no hover (phones):
 * - `play` true starts the animation (loops if the icon loops), false returns it to rest;
 *   a one-shot icon replays each time `play` turns true.
 * - Hover and touch still play it when `play` is not driving it.
 */
export function Icon({
  icon: I,
  size = 18,
  play,
  className,
  label,
}: {
  icon: AnimatedIconComponent;
  size?: number;
  play?: boolean;
  className?: string;
  /** Accessible name; omit for decorative icons next to text. */
  label?: string;
}) {
  const ref = useRef<AnimatedIconHandle>(null);

  useEffect(() => {
    if (play === undefined) return;
    if (play) ref.current?.startAnimation();
    else ref.current?.stopAnimation();
  }, [play]);

  const start = () => {
    if (!play) ref.current?.startAnimation();
  };
  const stop = () => {
    if (!play) ref.current?.stopAnimation();
  };

  return (
    <I
      ref={ref}
      size={size}
      className={cn("inline-flex shrink-0 items-center justify-center leading-none [&>svg]:block [&>svg]:overflow-visible", className)}
      onMouseEnter={start}
      onMouseLeave={stop}
      onTouchStart={start}
      onTouchEnd={() => setTimeout(stop, 600)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
