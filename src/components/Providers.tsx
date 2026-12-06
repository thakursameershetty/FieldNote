"use client";

import { useEffect } from "react";
import { FullScreen } from "@/components/FullScreen";
import { installHaptics } from "@/lib/haptics";
import { installSounds } from "@/lib/notify";
import { NoticeBanner, TechnicianNotifier } from "@/components/Notifier";
import { startSyncWorker } from "@/lib/offline/sync";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    startSyncWorker();
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const stopSounds = installSounds();
    const stopHaptics = installHaptics();
    return () => {
      stopSounds();
      stopHaptics?.();
    };
  }, []);
  return (
    <>
      {children}
      <FullScreen />
      <TechnicianNotifier />
      <NoticeBanner />
    </>
  );
}
