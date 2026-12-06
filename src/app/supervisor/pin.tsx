"use client";

import { LogoMark } from "@/components/Logo";
import { createContext, useContext, useEffect, useState } from "react";

const PinCtx = createContext<string>("");
export const usePin = () => useContext(PinCtx);
export const pinHeaders = (pin: string) => ({ "x-supervisor-pin": pin, "content-type": "application/json" });

/** Demo-only gate: a 4-digit PIN kept for this browser session. */
export function PinGate({ children }: { children: React.ReactNode }) {
  const [pin, setPin] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    // Read sessionStorage after hydration so server and client render the same first frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPin(sessionStorage.getItem("fieldnote:pin") ?? "");
  }, []);

  const tryPin = async (p: string) => {
    const r = await fetch("/api/approvals", { headers: pinHeaders(p) });
    if (r.ok) {
      sessionStorage.setItem("fieldnote:pin", p);
      setPin(p);
      setErr("");
    } else setErr("Wrong PIN");
  };

  if (pin === null) return null;
  if (!pin)
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6">
        <p className="inline-flex items-center gap-2 text-[15px] font-semibold text-signal">
          <LogoMark size={22} /> FieldNote
        </p>
        <h1 className="-mt-2 text-[34px] font-semibold tracking-[-0.045em]">Supervisor</h1>
        <p className="text-sm text-muted">Enter the 4-digit PIN from the README.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void tryPin(input);
          }}
          className="flex gap-2"
        >
          <input
            inputMode="numeric"
            autoFocus
            maxLength={4}
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))}
            className="glass-strong min-h-14 w-0 min-w-0 flex-1 rounded-full px-4 text-center text-2xl tracking-[0.5em] outline-signal"
            aria-label="PIN"
          />
          <button className="min-h-14 shrink-0 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal px-6 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)]">Open</button>
        </form>
        {err && <p className="text-sm text-danger">{err}</p>}
      </main>
    );
  return <PinCtx.Provider value={pin}>{children}</PinCtx.Provider>;
}
