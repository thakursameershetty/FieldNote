"use client";

import { LogoMark } from "@/components/Logo";
import { OneTimeCode } from "@/components/OneTimeCode";
import { haptic } from "@/lib/haptics";
import { createContext, useContext, useEffect, useState } from "react";

const PinCtx = createContext<string>("");
export const usePin = () => useContext(PinCtx);
export const pinHeaders = (pin: string) => ({ "x-supervisor-pin": pin, "content-type": "application/json" });

/** Demo-only gate: a 4-digit PIN kept for this browser session. */
export function PinGate({ children }: { children: React.ReactNode }) {
  const [pin, setPin] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    // Read sessionStorage after hydration so server and client render the same first frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPin(sessionStorage.getItem("fieldnote:pin") ?? "");
  }, []);

  /* The code row asks; the server answers. A right PIN lets the
     row fuse into "Verified" before the dashboard replaces it. */
  const tryPin = async (p: string) => {
    const r = await fetch("/api/approvals", { headers: pinHeaders(p) }).catch(() => null);
    if (r?.ok) {
      setErr("");
      haptic("success");
      setTimeout(() => {
        sessionStorage.setItem("fieldnote:pin", p);
        setPin(p);
      }, 1600);
      return true;
    }
    haptic("error");
    setErr(r ? "Wrong PIN. Try again." : "Couldn't check the PIN. Check your connection.");
    return false;
  };

  if (pin === null) return null;
  if (!pin)
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="inline-flex items-center gap-2 text-[15px] font-semibold text-signal">
          <LogoMark size={22} /> FieldNote
        </p>
        <h1 className="-mt-2 text-[34px] font-semibold tracking-[-0.045em]">Supervisor</h1>
        <p className="text-sm text-muted">Enter the 4-digit supervisor PIN.</p>
        <p className="rounded-full bg-signal/10 px-4 py-1.5 text-[14px] font-semibold text-signal">
          Demo PIN: <span className="tracking-[0.2em]">2041</span>
        </p>
        <div className="mt-2 flex w-full justify-center">
          <OneTimeCode length={4} onComplete={tryPin} autoFocus label="Supervisor PIN" />
        </div>
        <p className="min-h-5 text-sm text-danger" role="status" aria-live="polite">
          {err}
        </p>
      </main>
    );
  return <PinCtx.Provider value={pin}>{children}</PinCtx.Provider>;
}
