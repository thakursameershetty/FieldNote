"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTechId } from "@/hooks/useTechId";
import { usePoll } from "@/hooks/usePoll";
import { notify, onNotice, type Notice } from "@/lib/notify";
import type { Approval, ApprovalType, VoiceMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND: Record<ApprovalType, string> = {
  discount: "discount",
  warranty: "warranty claim",
  over_limit: "big bill",
  stock_out: "stock-out",
  review: "bill check",
};
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const clip = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const person = (name?: string) => (name && name !== "Team lead" ? name : "Supervisor");

type TechApproval = Pick<Approval, "id" | "jobId" | "jobNumber" | "type" | "status" | "beforeInr" | "afterInr" | "decidedBy" | "auto">;
type TechJob = { id: string; number: number; appliance: string; area: string; complaint?: string; customer?: string; lead: boolean };
type TechMessage = Pick<VoiceMessage, "id" | "fromName" | "jobId" | "jobNumber" | "english" | "transcript" | "translations" | "decision">;

/**
 * The technician's phone: hears the supervisor's decision (chime or soft fall) and their
 * messages on every screen, and gets a system notification when the app is in the background.
 * Anything already there when the app opens is history, not news.
 */
export function TechnicianNotifier() {
  const path = usePathname();
  const [techId] = useTechId();
  // Not on the supervisor console or the customer's invoice page.
  const off = path.startsWith("/supervisor") || path.startsWith("/i/");
  const { data } = usePoll<{ jobs: TechJob[]; approvals: TechApproval[]; messages: TechMessage[] }>(off ? null : `/api/notifications?technicianId=${techId}`, 3000);
  const { data: me } = usePoll<{ technician?: { languages?: string[] } }>(off ? null : `/api/jobs?tech=${techId}`, 0);
  const lang = me?.technician?.languages?.[0];
  const seen = useRef<{ tech: string; status: Map<string, string>; msgs: Set<string>; jobs: Set<string> } | null>(null);
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  useEffect(() => {
    if (!data) return;
    // A new technician on this phone starts a fresh history.
    if (!seen.current || seen.current.tech !== techId) {
      seen.current = {
        tech: techId,
        status: new Map(data.approvals.map((a) => [a.id, a.status])),
        msgs: new Set(data.messages.map((m) => m.id)),
        jobs: new Set(data.jobs.map((j) => j.id)),
      };
      return;
    }
    const s = seen.current;
    // A job the supervisor just gave them (or a crew they were just added to).
    for (const j of data.jobs) {
      if (s.jobs.has(j.id)) continue;
      s.jobs.add(j.id);
      notify({
        title: j.lead ? `New job #${j.number} · ${j.appliance}` : `Added to job #${j.number} · ${j.appliance}`,
        body: [j.customer, j.area, j.complaint].filter(Boolean).join(" · "),
        tag: `job-${j.id}`,
        url: `/job/${j.id}`,
        sound: "request",
        tone: "signal",
      });
    }
    for (const a of data.approvals) {
      const was = s.status.get(a.id);
      s.status.set(a.id, a.status);
      if (was !== "pending" || (a.status !== "approved" && a.status !== "rejected")) continue;
      const ok = a.status === "approved";
      const who = person(a.decidedBy);
      const onIt = pathRef.current === `/job/${a.jobId}`;
      notify(
        {
          title:
            a.auto === "demo"
              ? `The ${KIND[a.type]} was auto-approved (demo mode)`
              : a.auto === "timeout"
                ? `No answer on the ${KIND[a.type]}: normal price`
                : `${who} ${ok ? "approved" : "said no to"} the ${KIND[a.type]}`,
          body: [a.jobNumber && `Job #${a.jobNumber}`, ok ? `Total ${inr(a.afterInr)}` : a.type === "discount" || a.type === "warranty" ? `Total stays ${inr(a.beforeInr)}` : "Call your supervisor"]
            .filter(Boolean)
            .join(" · "),
          tag: `approval-${a.id}`,
          url: `/job/${a.jobId}`,
          sound: ok ? "approve" : "reject",
          tone: ok ? "done" : "danger",
        },
        // The job screen already gives its own buzz for the decision.
        { haptic: !onIt },
      );
    }
    for (const m of data.messages) {
      if (s.msgs.has(m.id)) continue;
      s.msgs.add(m.id);
      // A decision message is already announced by the approval above.
      if (m.decision) continue;
      const text = (lang && m.translations?.[lang]) || m.english || m.transcript || "Voice message";
      notify({
        title: `${person(m.fromName)}${m.jobNumber ? ` · Job #${m.jobNumber}` : ""}`,
        body: clip(text),
        tag: `msg-${m.id}`,
        url: m.jobId ? `/job/${m.jobId}` : "/",
        sound: "message",
        tone: "signal",
      });
    }
  }, [data, techId, lang]);
  return null;
}

/**
 * The supervisor's console: a two-note ping for every new request or question, a light
 * drop for every technician message, and system notifications while the tab is hidden.
 */
export function SupervisorNotifier({ pending, headers }: { pending: Approval[] | undefined; headers: Record<string, string> }) {
  const { data: msgs } = usePoll<{ messages: VoiceMessage[] }>("/api/messages", 4000, { headers });
  const seenAps = useRef<Set<string> | null>(null);
  const seenMsgs = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!pending) return;
    if (!seenAps.current) {
      seenAps.current = new Set(pending.map((a) => a.id));
      return;
    }
    for (const a of pending) {
      if (seenAps.current.has(a.id)) continue;
      seenAps.current.add(a.id);
      const who = a.technicianName ?? "A technician";
      const money = a.beforeInr !== a.afterInr ? `${inr(a.beforeInr)} → ${inr(a.afterInr)}` : inr(a.afterInr);
      notify({
        title: a.afterCommit ? `${who}: toolbox short` : `${who} needs a ${KIND[a.type]} OK`,
        body: [a.jobNumber && `Job #${a.jobNumber}`, a.appliance, !a.afterCommit && money].filter(Boolean).join(" · "),
        tag: `request-${a.id}`,
        url: "/supervisor",
        sound: "request",
        tone: "signal",
      });
    }
  }, [pending]);

  useEffect(() => {
    if (!msgs) return;
    if (!seenMsgs.current) {
      seenMsgs.current = new Set(msgs.messages.map((m) => m.id));
      return;
    }
    for (const m of msgs.messages) {
      if (seenMsgs.current.has(m.id)) continue;
      seenMsgs.current.add(m.id);
      if (m.from !== "technician") continue;
      const n = m.media?.length ?? 0;
      const photos = n ? `${n} ${m.media!.every((x) => x.kind === "video") ? (n === 1 ? "video" : "videos") : n === 1 ? "photo" : "photos"}` : null;
      notify({
        title: `${m.ask ? "Question from " : ""}${m.fromName}${m.jobNumber ? ` · Job #${m.jobNumber}` : ""}`,
        body: clip([photos, m.english || m.transcript].filter(Boolean).join(" · ") || "Voice message"),
        tag: `msg-${m.id}`,
        url: `/supervisor?c=${encodeURIComponent(m.technicianId)}`,
        // FieldNote asking on the technician's behalf waits on you: same ping as a request.
        sound: m.ask ? "request" : "message",
        tone: "ink",
      });
    }
  }, [msgs]);
  return null;
}

/** The in-app banner: slides in at the top for a few seconds; tap to open what it's about. */
export function NoticeBanner() {
  const router = useRouter();
  const [n, setN] = useState<(Notice & { id: number }) | null>(null);
  useEffect(() => onNotice(setN), []);
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => setN((cur) => (cur?.id === n.id ? null : cur)), 4500);
    return () => clearTimeout(t);
  }, [n]);
  const dot = { done: "bg-done", danger: "bg-danger", signal: "bg-signal", ink: "bg-ink" }[n?.tone ?? "signal"];
  return (
    <div className="pointer-events-none fixed inset-x-3 top-[max(10px,env(safe-area-inset-top))] z-[70] mx-auto max-w-md" aria-live="polite">
      <AnimatePresence>
        {n && (
          <motion.button
            key={n.id}
            type="button"
            data-haptic="off"
            initial={{ y: -24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -16, opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            onDragEnd={(_, i) => i.offset.y < -20 && setN(null)}
            onClick={() => {
              setN(null);
              if (n.url) router.push(n.url);
            }}
            className="pointer-events-auto flex w-full items-center gap-3 rounded-[20px] border border-ink/[0.06] bg-white/95 p-3 pl-3.5 text-left shadow-[0_18px_40px_-16px_rgba(16,24,40,0.45)] backdrop-blur-xl"
          >
            <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-white", dot)} aria-hidden>
              {n.sound === "approve" ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5 10 17 19 7.5" />
                </svg>
              ) : n.sound === "reject" ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                </svg>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-ink">{n.title}</span>
              {n.body && <span className="line-clamp-2 block text-[13px] text-muted">{n.body}</span>}
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
