"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { XIcon } from "@/components/icons/x";

/**
 * Full screen on phones, without the browser's address bar.
 * - Installed (home screen): the manifest already opens it full screen. Nothing to do.
 * - Android Chrome tab: go full screen on the first tap (browsers only allow it after a tap).
 *   If the technician leaves full screen themselves, stay out until the next visit.
 *   Leaving because the camera or file picker opened doesn't count.
 * - iPhone Safari can't do this for web pages: a one-time tip to add it to the home screen.
 * - Android: a one-time banner to install it as an app.
 */
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const TIP_KEY = "fieldnote:install-tip";
const OFF_KEY = "fieldnote:fullscreen-off";

const installed = () =>
  matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const phone = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
const iPhone = () => /iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && screen.width < 820);

export function FullScreen() {
  const [tip, setTip] = useState<null | "ios" | "android">(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    if (!phone() || installed()) return;

    // Android: the browser offers installing; keep it for our own button.
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
      if (!localStorage.getItem(TIP_KEY)) setTip("android");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    let tipTimer: ReturnType<typeof setTimeout> | undefined;
    if (iPhone() && !localStorage.getItem(TIP_KEY)) tipTimer = setTimeout(() => setTip("ios"), 2500);

    // Full screen on tap, where the browser supports it (Android; not iPhone).
    const canFull = !!document.documentElement.requestFullscreen && document.fullscreenEnabled;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
    };
    const onChange = () => {
      if (document.fullscreenElement) return;
      // Out because the camera app or a picker took over (the page hides a moment later):
      // fine, come back on the next tap. Otherwise the technician chose to leave.
      setTimeout(() => {
        if (document.fullscreenElement || document.hidden || Date.now() - hiddenAt < 4000) return;
        sessionStorage.setItem(OFF_KEY, "1");
      }, 1500);
    };
    const onTap = (e: PointerEvent) => {
      if (!e.isTrusted || document.fullscreenElement || sessionStorage.getItem(OFF_KEY)) return;
      // Not while picking files: the picker would close full screen straight away.
      if ((e.target as Element | null)?.closest?.('input[type="file"]')) return;
      document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
    };
    if (canFull) {
      document.addEventListener("visibilitychange", onVisibility);
      document.addEventListener("fullscreenchange", onChange);
      document.addEventListener("pointerup", onTap, { capture: true });
    }
    return () => {
      clearTimeout(tipTimer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("pointerup", onTap, { capture: true });
    };
  }, []);

  if (!tip) return null;
  const close = () => {
    localStorage.setItem(TIP_KEY, "1");
    setTip(null);
  };
  return (
    <div
      role="dialog"
      aria-label="Use FieldNote full screen"
      data-haptic="off"
      className="fixed inset-x-3 top-[max(10px,env(safe-area-inset-top))] z-[60] mx-auto flex max-w-md items-center gap-3 rounded-[20px] border border-white/10 bg-[#17171F]/95 p-3 pl-3.5 text-white shadow-[0_18px_40px_-16px_rgba(0,0,0,0.7)] backdrop-blur-xl"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 text-[13px] leading-snug">
        <p className="font-semibold">Use FieldNote full screen</p>
        {tip === "ios" ? (
          <p className="text-white/65">
            Tap <ShareGlyph /> Share, then <span className="font-semibold text-white">Add to Home Screen</span>. It opens like an app, no browser bar.
          </p>
        ) : (
          <p className="text-white/65">Install it: opens like an app, no browser bar.</p>
        )}
      </div>
      {tip === "android" && install && (
        <button
          type="button"
          onClick={async () => {
            await install.prompt().catch(() => undefined);
            setInstall(null);
            close();
          }}
          className="h-9 shrink-0 rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#0B0B10] active:scale-95"
        >
          Install
        </button>
      )}
      <button type="button" aria-label="Not now" onClick={close} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 active:scale-95">
        <Icon icon={XIcon} size={15} />
      </button>
    </div>
  );
}

function ShareGlyph() {
  return (
    <svg aria-label="Share" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-0.5 inline -translate-y-px text-[#8AB4FF]">
      <path d="M12 3v12" />
      <path d="m8 7 4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}
