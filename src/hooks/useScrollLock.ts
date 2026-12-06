"use client";

import { useEffect } from "react";

let locks = 0;
let saved: { html: string; body: string; pad: string } | null = null;

/**
 * Stops the page behind a sheet or full-screen panel from scrolling while it's open.
 * Counted, so two open at once (a sheet over the chat) unlock only when both close.
 * The scrollbar's width is kept as padding so the page doesn't shift sideways.
 */
export function useScrollLock(active: boolean, onlyWhen?: string) {
  useEffect(() => {
    // `onlyWhen`: a media query, e.g. a panel that is full screen only on phones.
    if (!active || (onlyWhen && !window.matchMedia(onlyWhen).matches)) return;
    const html = document.documentElement;
    const body = document.body;
    if (locks++ === 0) {
      saved = { html: html.style.overflow, body: body.style.overflow, pad: body.style.paddingRight };
      const bar = window.innerWidth - html.clientWidth;
      html.style.overflow = "hidden";
      body.style.overflow = "hidden";
      if (bar > 0) body.style.paddingRight = `${bar}px`;
    }
    return () => {
      if (--locks === 0 && saved) {
        html.style.overflow = saved.html;
        body.style.overflow = saved.body;
        body.style.paddingRight = saved.pad;
        saved = null;
      }
    };
  }, [active, onlyWhen]);
}
