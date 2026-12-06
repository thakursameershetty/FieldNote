"use client";

import { cn } from "@/lib/utils";
import { useEffect, useRef } from "react";

export interface TLine {
  id: string | number;
  role: "technician" | "agent" | "system";
  text: string;
  final?: boolean;
  at?: string;
}

/** Technician on the right, agent on the left, in whatever script was spoken. */
export function Transcript({ lines, greeting }: { lines: TLine[]; greeting?: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Block body on purpose: newer browsers return a Promise from scrollIntoView.
    void end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines]);
  return (
    <div className="flex flex-col gap-2.5">
      {greeting && !lines.length && (
        <div className="glass max-w-[85%] self-start rounded-3xl rounded-bl-md px-4 py-3 text-left text-[15px] leading-snug">{greeting}</div>
      )}
      {lines.filter((l) => hasWords(l.text)).map((l) => {
        // Walkie-talkie lines are saved as "Supervisor (voice): …": show who and what, in normal case
        // (letter-spaced capitals break Telugu and Hindi letters apart).
        const walkie = l.role === "system" ? /^(.{1,40}?) \(voice\): ([\s\S]*)$/.exec(l.text) : null;
        if (walkie) {
          return (
            <div key={l.id} className="self-center w-[92%] rounded-2xl border border-signal/15 bg-pastel/60 px-4 py-2.5 text-left">
              <p className="text-[11px] font-semibold text-signal">{walkie[1] === "Team lead" ? "Supervisor" : walkie[1]} · walkie-talkie</p>
              <p className="mt-0.5 text-[14px] leading-snug text-ink">{walkie[2]}</p>
            </div>
          );
        }
        return l.role === "system" ? (
          <div key={l.id} className={cn("self-center rounded-full px-3 py-1 text-muted", /^[\x00-\x7F]*$/.test(l.text) ? "mono-label text-[10px]" : "text-[12px]")}>
            {l.text}
          </div>
        ) : (
          <div
            key={l.id}
            className={`max-w-[85%] rounded-3xl px-4 py-3 text-[15px] leading-snug ${
              l.role === "technician"
                ? "self-end rounded-br-md bg-gradient-to-b from-[#4A82FF] to-signal text-left text-white shadow-[0_10px_24px_-12px_rgba(51,112,247,0.7)]"
                : "glass self-start rounded-bl-md text-left text-ink"
            } ${l.final === false ? "opacity-80" : ""}`}
          >
            {l.text}
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

/** Lines that are only dashes, dots or underscores (a cut-off reply) are noise, not conversation. */
export const hasWords = (t: string) => /[\p{L}\p{N}]/u.test(t);
