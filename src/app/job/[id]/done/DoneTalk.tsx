"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlassCard } from "@/components/glass";
import { HoldToTalk, MessageBubble, sendWalkie } from "@/components/Walkie";
import { useTechId } from "@/hooks/useTechId";
import { usePoll } from "@/hooks/usePoll";
import { haptic } from "@/lib/haptics";
import type { VoiceMessage } from "@/lib/types";

/**
 * Talking to the supervisor after the bill is out ("the customer wants a stand too, shall I?").
 * The job's recent messages, new replies played aloud in the technician's language, and
 * Hold to talk.
 */
export function DoneTalk({ jobId, supervisorName, hearLang }: { jobId: string; supervisorName?: string; hearLang?: string }) {
  const [techId] = useTechId();
  const sup = supervisorName && supervisorName !== "Supervisor" ? supervisorName : "supervisor";
  const { data, reload } = usePoll<{ messages: VoiceMessage[] }>(`/api/messages?technicianId=${techId}`, 2500);
  const msgs = useMemo(() => (data?.messages ?? []).filter((m) => m.jobId === jobId || !m.jobId), [data, jobId]);
  const [toast, setToast] = useState<string | null>(null);

  // A reply that arrives while this screen is open plays by itself; older ones are history.
  const seen = useRef<Set<string> | null>(null);
  const [autoPlayId, setAutoPlayId] = useState<string | null>(null);
  useEffect(() => {
    if (!data) return;
    if (!seen.current) {
      seen.current = new Set(msgs.map((m) => m.id));
      return;
    }
    for (const m of msgs) {
      if (seen.current.has(m.id)) continue;
      seen.current.add(m.id);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (m.from === "supervisor" && !m.media?.length) setAutoPlayId(m.id);
    }
  }, [data, msgs]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [msgs.length]);

  const send = useCallback(
    async (blob: Blob, durationSec: number) => {
      const m = await sendWalkie({ from: "technician", technicianId: techId, jobId, blob, durationSec });
      seen.current?.add(m.id);
      await reload();
      haptic("success");
      setToast(`Sent to ${sup}`);
      setTimeout(() => setToast(null), 2200);
    },
    [techId, jobId, reload, sup],
  );

  const mine = (m: VoiceMessage) => m.from === "technician" && m.technicianId === techId;
  return (
    <GlassCard className="p-4">
      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">Talk to {sup}</p>
      {msgs.length > 0 && (
        <div className="mt-3 flex max-h-[360px] flex-col gap-3 overflow-y-auto">
          {msgs.slice(-4).map((m) => (
            <MessageBubble
              key={m.id}
              m={m}
              mine={mine(m)}
              autoPlay={m.id === autoPlayId}
              listenLang={mine(m) ? undefined : hearLang}
            />
          ))}
          <div ref={end} />
        </div>
      )}
      <HoldToTalk size="lg" className="mt-3 w-full" label={`Hold to talk to ${sup}`} onRecorded={send} />
      {toast && <p className="mt-2 text-center text-[13px] font-semibold text-done">{toast}</p>}
    </GlassCard>
  );
}
