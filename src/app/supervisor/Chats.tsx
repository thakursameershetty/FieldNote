"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { haptic } from "@/lib/haptics";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { ArrowRightIcon } from "@/components/icons/arrow-right";
import { CheckIcon } from "@/components/icons/check";
import { MicIcon } from "@/components/icons/mic";
import { SendIcon } from "@/components/icons/send";
import { SparklesIcon } from "@/components/icons/sparkles";
import { XIcon } from "@/components/icons/x";
import { UsersIcon } from "@/components/icons/users";
import { isBroadcast, teamTarget } from "@/lib/broadcast";
import { MessageBubble, useWalkie, walkieText } from "@/components/Walkie";
import { langByCode } from "@/lib/languages";
import { langName } from "@/lib/team-lang";
import { usePoll } from "@/hooks/usePoll";
import { useScrollLock } from "@/hooks/useScrollLock";
import type {
  Approval,
  ApplianceType,
  JobFinding,
  JobStatus,
  VoiceMessage,
} from "@/lib/types";
import { inr } from "@/lib/util";
import { cn } from "@/lib/utils";
import { useApprovalRules } from "./auto-approve";
import { useSupervisorLang } from "./lang";
import { inLocation, teamLabel, useLocations } from "./location";
import { pinHeaders, usePin } from "./pin";
import { Avatar, PageHeader, TalkAvatar, type TalkTarget, useTalk } from "./ui";
import { SearchBar, searchWords } from "@/components/SearchBar";
import { AddToBill } from "@/components/AddToBill";

interface BoardJob {
  id: string;
  number: number;
  technicianId: string;
  crew?: string[];
  appliance: { type: ApplianceType; label: string };
  area: string;
  status: JobStatus;
  complaint?: string;
  createdAt: string;
  billedAt?: string;
  totalInr?: number;
  invoice?: Bill;
  /** Every bill the job has had, oldest first (a new one after each add-on). */
  invoices?: Bill[];
  customer: { name: string } | null;
  findings?: JobFinding[];
}
interface Board {
  technicians: {
    id: string;
    name: string;
    team: string;
    languages: string[];
    openJobs: number;
  }[];
  jobs: BoardJob[];
}
interface Member {
  id: string;
  name: string;
  job: {
    id: string;
    number: number;
    appliance: string;
    area: string;
    status: string;
  } | null;
}

interface Bill {
  token: string;
  totalInr: number;
  items: string[];
  discountInr: number;
  sent: boolean;
  customerName: string;
  version?: number;
  added?: string[];
  replaced?: boolean;
  at?: string;
}

type Item =
  | { kind: "msg"; at: string; m: VoiceMessage }
  | { kind: "request"; at: string; a: Approval }
  | { kind: "event"; at: string; text: string; jobId?: string; bill?: { jobId: string; number: number; appliance: string; bill?: Bill; totalInr?: number } }
  | {
      kind: "finding";
      at: string;
      f: JobFinding;
      jobId: string;
      jobNumber: number;
    };

/** One of this person's open jobs, for the pills above the chat. */
interface ConvoJob {
  id: string;
  number: number;
  status: JobStatus;
  customer: string;
  appliance: string;
  /** Everyone on it, lead first, when it's more than one person. */
  crew: string[];
}

interface Convo {
  id: string;
  name: string;
  target: TalkTarget;
  status: string;
  items: Item[];
  pending: number;
  last?: Item;
  jobs: ConvoJob[];
  /** The language they hear voice notes in (their main one). */
  lang?: string;
}

const JOB_PILL: Partial<Record<JobStatus, [string, string, string]>> = {
  awaiting_approval: ["Needs you", "bg-offline-bg text-offline", "bg-offline"],
  in_progress: ["On it", "bg-pastel text-signal", "bg-signal"],
  ready_to_close: ["Billing", "bg-pastel text-signal", "bg-signal"],
  assigned: ["Not started", "bg-white text-ink/70", "bg-ink/25"],
};
const JOB_ORDER: Record<string, number> = {
  awaiting_approval: 0,
  in_progress: 1,
  ready_to_close: 2,
  assigned: 3,
};

/** Which job a chat item belongs to (if any). */
const jobOf = (i: Item) =>
  i.kind === "msg" ? i.m.jobId : i.kind === "request" ? i.a.jobId : i.jobId;

const FINDING: Record<JobFinding["kind"], [string, string]> = {
  fault: ["Fault found", "bg-offline-bg text-offline"],
  measurement: ["Reading", "bg-pastel text-signal"],
  part_needed: ["Part needed", "bg-[#FFF1E6] text-[#C2410C]"],
  step_done: ["Done", "bg-done-bg text-done"],
  safety: ["Safety", "bg-[#FDECEC] text-[#C62828]"],
  note: ["Note", "bg-mist text-muted"],
};
/** Camera help counts as "live" for this long after the last thing FieldNote logged. */
const HELP_LIVE_MS = 3 * 60_000;

const TYPE: Record<Approval["type"], string> = {
  discount: "Discount request",
  warranty: "Warranty claim",
  over_limit: "Over the limit",
  stock_out: "Part not in toolbox",
  review: "Check before billing",
};

/** Raised after the bill went out (toolbox short a part): a restock notice, not a yes/no. */
const isRestock = (a: Approval) =>
  a.afterCommit ||
  (a.type === "stock_out" && a.reasonQuote.endsWith("at commit"));

const STATUS_LINE: Record<string, string> = {
  awaiting_approval: "Waiting for you",
  in_progress: "On a job",
  assigned: "Heading to a job",
};

function clock(iso: string, now: number) {
  const d = new Date(iso);
  const days = Math.floor(
    (new Date(now).setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) /
      86_400_000,
  );
  if (days <= 0)
    return d.toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function preview(i: Item | undefined) {
  if (!i) return "No messages yet";
  if (i.kind === "event") return i.text;
  if (i.kind === "finding") return `On camera · ${i.f.text}`;
  if (i.kind === "request") {
    const a = i.a;
    return `${isRestock(a) ? "Restock needed" : TYPE[a.type]} · ${a.beforeInr === a.afterInr ? inr(a.afterInr) : `${inr(a.beforeInr)} → ${inr(a.afterInr)}`}`;
  }
  const m = i.m;
  if (m.ask) return `❓ ${m.english || m.transcript}`;
  if (m.media?.length) {
    const photos = m.media.filter((x) => x.kind === "photo").length;
    const videos = m.media.length - photos;
    const what = [
      photos && `${photos} photo${photos > 1 ? "s" : ""}`,
      videos && `${videos} video${videos > 1 ? "s" : ""}`,
    ]
      .filter(Boolean)
      .join(" + ");
    return `📷 ${what}${m.transcript ? ` · ${m.transcript}` : ""}`;
  }
  // What was said, when it's in Latin script (English, Tenglish, Hinglish); else the English gist.
  const said =
    m.transcript && !/[^\u0000-\u024F\u2000-\u206F\u20B9]/.test(m.transcript)
      ? m.transcript
      : m.english || m.transcript;
  return `${m.from === "supervisor" ? "You: " : ""}${said || "Voice message"}`;
}

// What the supervisor last looked at in each chat (this browser only), for unread counts.
const SEEN_KEY = "fieldnote:seen";
const readSeen = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}");
  } catch {
    return {};
  }
};

/**
 * Approvals, as chats: one conversation per technician. Their requests arrive as
 * cards you approve in place; voice messages both ways sit in between. Along the
 * top, everyone's face: hold one to talk to that person.
 */
export function Chats() {
  const pin = usePin();
  const router = useRouter();
  const params = useSearchParams();
  const h = { headers: pinHeaders(pin) };
  const { data: board, reload: reloadBoard } = usePoll<Board>(
    "/api/dispatch",
    4000,
    h,
  );
  const { data: aps, reload: reloadAps } = usePoll<{
    pending: Approval[];
    decided: Approval[];
  }>("/api/approvals", 2000, h);
  const { data: msgs, reload: reloadMsgs } = usePoll<{
    messages: VoiceMessage[];
  }>("/api/messages", 2000, h);
  const { data: team } = usePoll<{ team: Member[] }>("/api/team", 4000, h);
  const [filter, setFilter] = useState<"all" | "pending">("all");
  const [query, setQuery] = useState("");
  const { location } = useLocations();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const reloadAll = () =>
    Promise.all([reloadAps(), reloadMsgs(), reloadBoard()]);
  const talk = useTalk(reloadAll);

  const convos = useMemo<Convo[]>(() => {
    if (!board) return [];
    const jobs = new Map(board.jobs.map((j) => [j.id, j]));
    const messages = msgs?.messages ?? [];
    const approvals = [...(aps?.pending ?? []), ...(aps?.decided ?? [])];
    const nameOf = (id: string) =>
      board.technicians.find((x) => x.id === id)?.name ?? id;
    // Only the people at the location being looked at.
    const here = board.technicians.filter((t) => inLocation(location, t.team));
    const people = here.map((t) => {
      const member = team?.team.find((m) => m.id === t.id);
      // Their jobs: the ones they lead and the ones they help on.
      const on = (j?: BoardJob) =>
        !!j && (j.technicianId === t.id || !!j.crew?.includes(t.id));
      const items: Item[] = [
        ...messages
          // Theirs, plus anything said on a job they share with others.
          .filter(
            (m) =>
              m.technicianId === t.id || (!!m.jobId && on(jobs.get(m.jobId))),
          )
          .map((m) => ({ kind: "msg" as const, at: m.createdAt, m })),
        ...approvals
          .filter(
            (a) =>
              (jobs.get(a.jobId)?.technicianId ??
                board.technicians.find((x) => x.name === a.technicianName)
                  ?.id) === t.id,
          )
          .map((a) => ({ kind: "request" as const, at: a.createdAt, a })),
        // What FieldNote logged while helping on camera.
        ...board.jobs
          .filter((j) => on(j))
          .flatMap((j) =>
            (j.findings ?? []).map((f) => ({
              kind: "finding" as const,
              at: f.at,
              f,
              jobId: j.id,
              jobNumber: j.number,
            })),
          ),
        ...board.jobs
          .filter((j) => on(j))
          .flatMap((j) => [
            {
              kind: "event" as const,
              // Never after the job's first request or message (seeded jobs can carry a later timestamp).
              at: [
                j.createdAt,
                ...approvals
                  .filter((a) => a.jobId === j.id)
                  .map((a) => a.createdAt),
                ...messages
                  .filter((m) => m.jobId === j.id)
                  .map((m) => m.createdAt),
              ].sort()[0],
              text: `Job #${j.number} assigned · ${j.customer?.name ?? "Customer"} · ${j.appliance.label}${
                j.technicianId !== t.id
                  ? ` · helping ${nameOf(j.technicianId)}`
                  : j.crew?.length
                    ? ` · with ${j.crew.map(nameOf).join(" & ")}`
                    : ""
              }`,
              jobId: j.id,
            },
            // One bill card per bill: the first, then a new one each time something is added.
            ...(j.billedAt
              ? (j.invoices?.length ? j.invoices : [j.invoice]).map((b, k) => ({
                  kind: "event" as const,
                  at: k === 0 ? j.billedAt! : (b?.at ?? j.billedAt!),
                  text: `Job #${j.number} ${k === 0 ? "billed" : `bill v${k + 1}`}${b?.totalInr ? ` · ${inr(b.totalInr)}` : ""}`,
                  jobId: j.id,
                  bill: { jobId: j.id, number: j.number, appliance: j.appliance.label, bill: b, totalInr: b ? b.totalInr : j.totalInr },
                }))
              : []),
          ]),
      ].sort(
        // Same moment: the assignment comes before what happened on the job.
        (a, b) =>
          a.at.localeCompare(b.at) ||
          (a.kind === "event" ? -1 : 0) - (b.kind === "event" ? -1 : 0),
      );
      const job = member?.job;
      return {
        id: t.id,
        name: t.name,
        target: { id: t.id, name: t.name, jobId: job?.id },
        lang: t.languages[0],
        status: (() => {
          // FieldNote logged something on camera a moment ago: say so.
          const help = items.findLast((i) => i.kind === "finding");
          if (
            help &&
            now - new Date(help.at).getTime() < HELP_LIVE_MS &&
            help.kind === "finding"
          )
            return `Getting help on camera · #${help.jobNumber}`;
          return job
            ? `${STATUS_LINE[job.status] ?? "On a job"} · #${job.number} · ${job.area}`
            : "Free";
        })(),
        items,
        pending:
          approvals.filter(
            (a) =>
              a.status === "pending" &&
              items.some((i) => i.kind === "request" && i.a.id === a.id),
          ).length +
          // A question FieldNote put to you for them, not answered yet.
          (() => {
            const lastAsk = items.findLastIndex(
              (i) => i.kind === "msg" && !!i.m.ask,
            );
            if (lastAsk < 0) return 0;
            return items
              .slice(lastAsk + 1)
              .some((i) => i.kind === "msg" && i.m.from === "supervisor")
              ? 0
              : 1;
          })(),
        last:
          [...items].reverse().find((i) => i.kind !== "event") ??
          items[items.length - 1],
        jobs: board.jobs
          .filter((j) => on(j) && j.status !== "closed")
          .sort(
            (a, b) =>
              (JOB_ORDER[a.status] ?? 9) - (JOB_ORDER[b.status] ?? 9) ||
              a.number - b.number,
          )
          .map((j) => ({
            id: j.id,
            number: j.number,
            status: j.status,
            customer: j.customer?.name ?? "Customer",
            appliance: j.appliance.label,
            crew: j.crew?.length ? [j.technicianId, ...j.crew].map(nameOf) : [],
          })),
      };
    });
    // The group chat: everyone (all locations), or everyone at this location.
    const broadcasts = messages
      .filter((m) =>
        location === "all"
          ? isBroadcast(m.technicianId)
          : m.technicianId === "all" || m.technicianId === teamTarget(location),
      )
      .map((m) => ({ kind: "msg" as const, at: m.createdAt, m }));
    const everyone: Convo = {
      id: "all",
      name:
        location === "all" ? "Everyone, all locations" : teamLabel(location),
      target: {
        id: teamTarget(location),
        name: location === "all" ? "everyone" : `the ${location} team`,
      },
      status: here.map((t) => t.name).join(", "),
      items: broadcasts,
      pending: 0,
      last: broadcasts[broadcasts.length - 1],
      jobs: [],
    };
    // The group chat is pinned on top; the people below, most recent activity first like any
    // chat app (a waiting request floats up because it is new).
    return [
      everyone,
      ...people.sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? "")),
    ];
  }, [board, msgs, aps, team, now, location]);

  const asked = params.get("c");
  const openId = asked && convos.some((c) => c.id === asked) ? asked : null;
  // Desktop always shows a chat: the one asked for, else whoever is waiting on you.
  const shownId = openId ?? convos.find((c) => c.pending)?.id ?? convos[0]?.id;
  const shown = convos.find((c) => c.id === shownId);
  // On phones the open chat covers the screen: keep the list behind it still.
  useScrollLock(!!openId, "(max-width: 767px)");

  // Mark the open chat as read.
  const lastAt = shown?.items[shown.items.length - 1]?.at;
  useEffect(() => {
    if (!shownId || !lastAt) return;
    const seen = readSeen();
    seen[shownId] = lastAt;
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  }, [shownId, lastAt]);
  const seen = readSeen();
  const unread = (c: Convo) =>
    c.id === openId
      ? 0
      : c.items.filter(
          (i) =>
            (i.kind === "msg"
              ? i.m.from === "technician"
              : i.kind === "request") && i.at > (seen[c.id] ?? ""),
        ).length;

  const open = (id: string | null) =>
    router.push(id ? `/supervisor?c=${id}` : "/supervisor", { scroll: false });
  // Search: every word must appear somewhere in the chat (name, jobs, customers, what was said).
  const words = searchWords(query);
  const matches = (c: Convo) => {
    if (!words.length) return true;
    const hay = [
      c.name,
      c.status,
      ...c.jobs.flatMap((j) => [`#${j.number}`, j.customer, j.appliance]),
      ...c.items.flatMap((i) =>
        i.kind === "msg"
          ? [i.m.transcript, i.m.english, ...Object.values(i.m.translations ?? {}), i.m.jobNumber ? `#${i.m.jobNumber}` : ""]
          : i.kind === "request"
            ? [i.a.reasonQuote, i.a.summary ?? "", i.a.jobNumber ? `#${i.a.jobNumber}` : ""]
            : i.kind === "event"
              ? [i.text]
              : [i.f.text],
      ),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const list = (filter === "pending" ? convos.filter((c) => c.pending) : convos).filter(matches);
  const pendingTotal = convos.reduce((s, c) => s + c.pending, 0);

  return (
    <div className="md:grid md:h-dvh md:grid-cols-[340px_minmax(0,1fr)] md:overflow-hidden lg:grid-cols-[380px_minmax(0,1fr)]">
      {/* Chat list */}
      <section className="flex min-h-0 flex-col pb-[calc(80px+env(safe-area-inset-bottom))] md:border-r md:border-ink/[0.06] md:bg-white/60 md:pb-0">
        <div className="px-4 pt-5 md:px-5 md:pt-7">
          <PageHeader
            title="Approvals"
            sub={
              pendingTotal
                ? `${pendingTotal} waiting on you`
                : `All clear · ${location === "all" ? "all locations" : teamLabel(location)}`
            }
          />
        </div>

        {/* Everyone's face: hold to talk, like a walkie-talkie. */}
        <div
          className="no-scrollbar -mb-1 mt-4 flex gap-2 overflow-x-auto px-3 pb-2 md:px-4"
          aria-label="Hold someone to talk to them"
        >
          {convos.length > 0 &&
            [
              convos.find((c) => c.id === "all")!,
              ...convos
                .filter((c) => c.id !== "all")
                .sort((a, b) => a.name.localeCompare(b.name)),
            ].map((c) => {
              const lastMsg = [...c.items]
                .reverse()
                .find(
                  (i): i is Extract<Item, { kind: "msg" }> => i.kind === "msg",
                );
              return (
                <TalkAvatar
                  key={c.id}
                  target={
                    c.id === "all"
                      ? { ...c.target, name: "Everyone" }
                      : c.target
                  }
                  size={58}
                  fresh={c.pending > 0 || unread(c) > 0}
                  speaking={
                    !!lastMsg &&
                    lastMsg.m.from === "technician" &&
                    now - Date.parse(lastMsg.at) < 60_000
                  }
                  sub={
                    c.id === "all"
                      ? "Broadcast"
                      : c.pending
                        ? "Needs you"
                        : c.status.split(" · ")[0]
                  }
                  onRecorded={talk.send(c.target)}
                />
              );
            })}
        </div>
        <p className="px-5 text-[12px] text-muted">
          Hold a face to talk. Let go to send.
        </p>

        {/* Search */}
        <div className="mt-3 px-4 md:px-5">
          <SearchBar value={query} onChange={setQuery} placeholder="Search names, jobs, messages" label="Search chats" />
        </div>

        <div className="mt-3 flex gap-2 px-4 md:px-5" role="tablist">
          {(
            [
              ["all", "All"],
              [
                "pending",
                `Needs you${pendingTotal ? ` · ${pendingTotal}` : ""}`,
              ],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={filter === k}
              onClick={() => setFilter(k)}
              className={cn(
                "min-h-9 rounded-full px-3.5 text-[13px] font-semibold transition",
                filter === k ? "bg-pastel text-signal" : "bg-mist text-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <ul className="mt-2 flex min-h-0 flex-1 flex-col overflow-y-auto px-2 md:px-3">
          {!board && (
            <li className="px-3 py-6 text-sm text-muted">Loading chats…</li>
          )}
          {board && !list.length && (
            <li className="px-3 py-6 text-sm text-muted">
              {words.length
                ? `No chats match “${query.trim()}”.`
                : "Nothing waiting on you. New requests show here within 2 seconds."}
            </li>
          )}
          {list.map((c) => {
            const n = unread(c);
            const active = c.id === shownId;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => open(c.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition",
                    active ? "md:bg-pastel/70" : "hover:bg-mist/80",
                  )}
                >
                  <Avatar id={c.id} name={c.name} size={50} />
                  <span className="min-w-0 flex-1 border-b border-ink/[0.05] pb-2.5 pt-0.5">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[16px] font-semibold tracking-[-0.01em]">
                          {c.name}
                        </span>
                        {c.id === "all" && (
                          <svg aria-label="Pinned" role="img" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted">
                            <path d="M12 17v5" />
                            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                          </svg>
                        )}
                      </span>
                      {c.last && (
                        <span
                          className={cn(
                            "shrink-0 text-[12px]",
                            n || c.pending
                              ? "font-semibold text-signal"
                              : "text-muted",
                          )}
                        >
                          {clock(c.last.at, now)}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1 text-[14px] text-muted">
                        {c.last?.kind === "msg" &&
                          !c.last.m.media?.length &&
                          !c.last.m.typed && (
                            <Icon
                              icon={MicIcon}
                              size={13}
                              className="shrink-0"
                            />
                          )}
                        <span className="truncate">{preview(c.last)}</span>
                      </span>
                      {c.pending > 0 ? (
                        <span className="shrink-0 rounded-full bg-signal px-2 py-0.5 text-[11px] font-bold text-white">
                          {c.pending > 1 ? `${c.pending} need you` : "Needs you"}
                        </span>
                      ) : n > 0 ? (
                        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-signal px-1.5 text-[11px] font-bold text-white">
                          {n}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* The open chat: full screen on phones, the right pane on desktop. */}
      {shown && (
        <section
          className={cn(
            "fixed inset-0 z-40 flex-col bg-white md:static md:z-auto md:flex md:min-h-0 md:min-w-0",
            openId ? "flex" : "hidden",
          )}
        >
          <ChatPane
            key={shown.id}
            c={shown}
            now={now}
            onBack={() => open(null)}
            talk={talk}
            onDecided={reloadAll}
          />
        </section>
      )}
      {talk.confirm}
    </div>
  );
}

function ChatPane({
  c,
  now,
  onBack,
  talk,
  onDecided,
}: {
  c: Convo;
  now: number;
  onBack: () => void;
  talk: ReturnType<typeof useTalk>;
  onDecided: () => Promise<unknown>;
}) {
  const pin = usePin();
  const [myLang] = useSupervisorLang();
  // Different languages: say so, since FieldNote translates both ways.
  const otherLang = c.lang && c.lang !== myLang ? langName(c.lang) : null;
  const end = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Several jobs at once: a pill per job above the chat; picking one shows only that job.
  const [picked, setPicked] = useState<string | null>(null);
  const focus = picked && c.jobs.some((j) => j.id === picked) ? picked : null;
  const focusJob = c.jobs.find((j) => j.id === focus);
  const items = focus ? c.items.filter((i) => jobOf(i) === focus) : c.items;
  const count = items.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count, focus]);

  const decide = async (id: string, decision: "approved" | "rejected") => {
    setBusy(id);
    await fetch(`/api/approvals/${id}`, {
      method: "POST",
      headers: pinHeaders(pin),
      body: JSON.stringify({ decision }),
    });
    await onDecided();
    setBusy(null);
  };

  const pendingNow = items.some(
    (i) => i.kind === "request" && i.a.status === "pending" && !isRestock(i.a),
  );
  // A date chip wherever the day changes, like any chat app.
  const rows = items.map((i, k) => ({
    i,
    chip:
      k === 0 ||
      new Date(items[k - 1].at).toDateString() !== new Date(i.at).toDateString()
        ? clock(i.at, now).includes(":")
          ? "Today"
          : clock(i.at, now)
        : null,
  }));

  return (
    <>
      <header className="flex items-center gap-3 border-b border-ink/[0.06] bg-white/90 px-3 pb-2.5 pt-[calc(10px+env(safe-area-inset-top))] backdrop-blur-xl md:px-5 md:py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to chats"
          className="grid h-10 w-10 place-items-center rounded-full text-ink md:hidden"
        >
          <Icon icon={ArrowLeftIcon} size={20} />
        </button>
        <Avatar id={c.id} name={c.name} size={42} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold tracking-[-0.01em]">
            {c.name}
          </p>
          <p className="truncate text-[12px] text-muted">
            {otherLang && (
              <span className="font-semibold text-signal">
                Speaks {otherLang} · translated ·{" "}
              </span>
            )}
            {c.status}
          </p>
        </div>
      </header>

      {c.jobs.length > 1 && (
        <nav
          aria-label={`${c.name}'s jobs`}
          className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-ink/[0.06] bg-white/90 px-3 py-2 backdrop-blur-xl md:px-5"
        >
          <button
            type="button"
            aria-pressed={!focus}
            onClick={() => setPicked(null)}
            className={cn(
              "inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 text-[13px] font-semibold transition",
              !focus
                ? "border-ink bg-ink text-white"
                : "border-ink/10 bg-white text-ink",
            )}
          >
            All jobs · {c.jobs.length}
          </button>
          {c.jobs.map((j) => {
            const [label, tone, dot] = JOB_PILL[j.status] ?? [
              "Open",
              "bg-white text-ink/70",
              "bg-ink/25",
            ];
            const on = focus === j.id;
            return (
              <button
                key={j.id}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked(on ? null : j.id)}
                title={`${j.customer} · ${j.appliance}`}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition",
                  on ? "border-signal ring-2 ring-signal/25" : "border-ink/10",
                  tone,
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-2 w-2 rounded-full",
                    dot,
                    j.status === "awaiting_approval" && "animate-pulse",
                  )}
                />
                #{j.number}
                <span className="max-w-[110px] truncate font-medium opacity-80">
                  {j.customer}
                </span>
                <span className="font-medium opacity-70">· {label}</span>
                {j.crew.length > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 font-medium opacity-70"
                    aria-label={`Crew: ${j.crew.join(", ")}`}
                  >
                    · <Icon icon={UsersIcon} size={12} />
                    {j.crew.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      <div className="chat-wall flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-4 md:px-8">
        {focusJob && (
          <div className="flex justify-center">
            <span className="rounded-full bg-white/90 px-3 py-1 text-[12px] text-muted shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
              Only job #{focusJob.number} · {focusJob.customer} ·{" "}
              {focusJob.appliance}
            </span>
          </div>
        )}
        {!items.length && (
          <p className="mx-auto mt-10 max-w-xs rounded-2xl bg-white/80 px-4 py-3 text-center text-[13px] text-muted">
            {c.id === "all"
              ? "Talk to the whole team at once: stock alerts, schedule changes, safety notes."
              : focusJob
                ? `Nothing on job #${focusJob.number} yet. Hold the mic to talk about it.`
                : `Nothing with ${c.name} yet. Hold the mic to talk.`}
          </p>
        )}
        {rows.map(({ i, chip }) => {
          const key =
            i.kind === "msg"
              ? i.m.id
              : i.kind === "request"
                ? i.a.id
                : i.kind === "finding"
                  ? i.f.id
                  : `${i.at}-${i.text}`;
          return (
            <div key={key} className="contents">
              {chip && (
                <div className="flex justify-center">
                  <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-muted shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
                    {chip}
                  </span>
                </div>
              )}
              {i.kind === "event" && i.bill ? (
                <BillCard {...i.bill} customer={i.bill.bill?.customerName} />
              ) : i.kind === "event" ? (
                <div className="flex justify-center">
                  <span className="max-w-[90%] truncate rounded-full bg-white/85 px-3 py-1 text-[12px] font-medium text-signal shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
                    {i.text}
                  </span>
                </div>
              ) : i.kind === "finding" ? (
                <FindingBubble f={i.f} jobNumber={i.jobNumber} now={now} />
              ) : i.kind === "msg" ? (
                <MessageBubble
                  m={i.m}
                  mine={i.m.from === "supervisor"}
                  compact
                  listenLang={i.m.from === "supervisor" ? undefined : myLang}
                />
              ) : (
                <RequestBubble
                  a={i.a}
                  now={now}
                  busy={busy === i.a.id}
                  onDecide={(d) => void decide(i.a.id, d)}
                />
              )}
            </div>
          );
        })}
        <div ref={end} />
      </div>

      <Composer
        target={focus ? { ...c.target, jobId: focus } : c.target}
        hint={
          c.id === "all"
            ? `Hold to talk to ${c.target.name}`
            : focusJob && !pendingNow
              ? focusJob.crew.length
                ? `Hold to talk · ${focusJob.crew.join(" & ")} hear it`
                : `Hold to talk about #${focusJob.number}`
              : pendingNow
                ? `Hold to talk · “okay, pampinchu” approves`
                : otherLang
                  ? `Hold to talk · ${c.name} hears it in ${otherLang}`
                  : `Hold to talk to ${c.name}`
        }
        // Picked a job: the message (and any notes the AI files) goes on that job.
        onRecorded={talk.send(focus ? { ...c.target, jobId: focus } : c.target)}
        onTyped={talk.sendText(
          focus ? { ...c.target, jobId: focus } : c.target,
        )}
      />
    </>
  );
}

/**
 * The bottom bar, like any chat app: type and send, or hold the mic and talk. Either way
 * FieldNote translates it for the technician and files any notes on the job.
 */
function Composer({
  target,
  hint,
  onRecorded,
  onTyped,
}: {
  target: TalkTarget;
  hint: string;
  onRecorded: (b: Blob, s: number) => Promise<void>;
  onTyped: (text: string) => Promise<void>;
}) {
  const [w, ring] = useWalkie({ onRecorded });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recordingUi = w.phase !== "idle" || !!w.error;
  const typing = text.trim().length > 0;
  const placeholder = hint.replace(/^Hold to talk/, "Type or hold mic");

  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setError(null);
    try {
      await onTyped(t);
      setText("");
      haptic("success");
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex items-end gap-2 border-t border-ink/[0.06] bg-white/95 px-3 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 md:px-5 md:pb-3">
      {recordingUi ? (
        <div
          className={cn(
            "flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-[24px] px-4 text-[14px]",
            w.recording
              ? "bg-[#E5484D]/10 font-semibold text-[#C7363B]"
              : w.error
                ? "bg-offline-bg text-offline"
                : "bg-mist text-muted",
          )}
          aria-live="polite"
        >
          {w.recording && (
            <span
              className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#E5484D]"
              aria-hidden
            />
          )}
          <span className="truncate">{walkieText(w, hint)}</span>
        </div>
      ) : (
        <div
          className={cn(
            "flex min-h-12 min-w-0 flex-1 items-center rounded-[24px] bg-mist px-4",
            error && "ring-1 ring-danger/40",
          )}
        >
          <textarea
            value={text}
            rows={1}
            maxLength={1000}
            disabled={sending}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
              // Grow with the message, up to about five lines.
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={error ?? placeholder}
            aria-label={`Message ${target.name}`}
            className={cn(
              "block max-h-[120px] w-full resize-none bg-transparent py-3 text-[15px] leading-snug text-ink outline-none placeholder:text-muted",
              error && "placeholder:text-danger",
              sending && "opacity-60",
            )}
          />
        </div>
      )}
      {typing && !recordingUi ? (
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending}
          aria-label={`Send to ${target.name}`}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#4A82FF] to-signal text-white shadow-[0_10px_24px_-10px_rgba(51,112,247,0.8)] transition active:scale-95 disabled:opacity-60"
        >
          <Icon icon={SendIcon} size={19} play={sending} />
        </button>
      ) : (
        <button
          type="button"
          {...w.handlers}
          disabled={w.phase === "sending"}
          aria-label={
            w.recording
              ? "Recording: release or tap to send"
              : `Hold to talk to ${target.name}`
          }
          className={cn(
            "relative grid h-12 w-12 shrink-0 select-none place-items-center rounded-full text-white transition [touch-action:none] [-webkit-touch-callout:none] active:scale-95 disabled:opacity-60",
            w.recording
              ? "bg-[#E5484D] shadow-[0_10px_24px_-10px_rgba(229,72,77,0.8)]"
              : "bg-gradient-to-b from-[#4A82FF] to-signal shadow-[0_10px_24px_-10px_rgba(51,112,247,0.8)]",
          )}
        >
          {w.recording && (
            <span
              ref={ring}
              aria-hidden
              className="absolute inset-0 rounded-full bg-[#E5484D]/30 transition-transform duration-75"
            />
          )}
          <Icon
            icon={MicIcon}
            size={20}
            play={w.recording}
            className="relative"
          />
        </button>
      )}
    </div>
  );
}

function waited(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  return m < 1
    ? "just now"
    : m < 60
      ? `${m} min`
      : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function SummaryTitle() {
  return (
    <p className="flex items-center gap-1.5 text-[12px] font-semibold text-signal">
      <Icon icon={SparklesIcon} size={12} /> Summary of the call
    </p>
  );
}

/**
 * The AI brief, in the supervisor's language or English. New requests come with both;
 * an older one is translated the first time its toggle is tapped.
 */
function CallSummary({ a }: { a: Approval }) {
  const [lang] = useSupervisorLang();
  const pin = usePin();
  const target = lang !== "en" ? langByCode(lang) : undefined;
  const saved = a.summaryLang === lang ? a.summaryLocal : undefined;
  const [fetched, setFetched] = useState<{ lang: string; text: string } | null>(
    null,
  );
  const local = saved ?? (fetched?.lang === lang ? fetched.text : undefined);
  const [choice, setChoice] = useState<"local" | "en" | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const showLocal =
    !!target && (choice === "local" || (choice === null && !!local));

  const pick = (c: "local" | "en") => {
    setChoice(c);
    if (c !== "local" || local || state === "busy" || !target) return;
    setState("busy");
    fetch(`/api/approvals/${a.id}/summary`, {
      method: "POST",
      headers: pinHeaders(pin),
      body: JSON.stringify({ lang }),
    })
      .then((r) => r.json())
      .then((j: { ok?: boolean; summaryLocal?: string }) => {
        if (!j.ok || !j.summaryLocal) throw new Error();
        setFetched({ lang, text: j.summaryLocal });
        setState("idle");
      })
      .catch(() => setState("failed"));
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <SummaryTitle />
        {target && (
          <div
            role="radiogroup"
            aria-label="Summary language"
            className="flex rounded-full bg-white/80 p-0.5 text-[11px] font-semibold"
          >
            {(
              [
                ["local", target.native],
                ["en", "EN"],
              ] as const
            ).map(([k, label]) => {
              const on = (k === "local") === showLocal;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pick(k)}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 transition",
                    on ? "bg-signal text-white" : "text-muted hover:text-ink",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {showLocal && !local ? (
        <p
          className={cn(
            "mt-0.5 text-[13px] text-muted",
            state === "busy" && "animate-pulse",
          )}
        >
          {state === "failed"
            ? "Couldn't translate right now. Try again in a minute."
            : `Translating into ${target?.name}…`}
        </p>
      ) : (
        <p
          lang={showLocal ? lang : "en"}
          className="mt-0.5 text-[14px] leading-snug"
        >
          {showLocal ? local : a.summary}
        </p>
      )}
    </>
  );
}

/** A request from the technician, as a card in the chat: the money, the brief, the decision. */
function RequestBubble({
  a,
  now,
  busy,
  onDecide,
}: {
  a: Approval;
  now: number;
  busy: boolean;
  onDecide: (d: "approved" | "rejected") => void;
}) {
  const restock = isRestock(a);
  const pending = a.status === "pending";
  const same = a.beforeInr === a.afterInr;
  const [rules] = useApprovalRules();
  const ageSec = Math.floor((now - Date.parse(a.createdAt)) / 1000);
  const rows = [
    ["Found", a.fault],
    ["Did", a.workDone],
    ["Bill", a.customerNote],
  ].filter((r): r is [string, string] => !!r[1]);
  const fresh = now - Date.parse(a.createdAt) < 30_000;
  return (
    <div className="flex max-w-[92%] flex-col gap-1.5 self-start md:max-w-[440px]">
      <p className="px-1 text-[11px] font-semibold text-muted">
        {a.technicianName ?? "Technician"} · Job #{a.jobNumber} ·{" "}
        {clock(a.createdAt, now)}
      </p>
      <div
        className={cn(
          "overflow-hidden rounded-[20px] rounded-bl-md bg-white shadow-[0_1px_2px_rgba(16,24,40,0.06)]",
          pending && !restock && "ring-2 ring-signal/30",
        )}
      >
        <div className="px-4 pb-3 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-lg bg-pastel px-2 py-0.5 text-[11px] font-semibold text-signal">
              {restock ? "Restock needed" : TYPE[a.type]}
            </span>
            {pending && (
              <span className="text-[12px] text-muted">
                Waiting {waited(a.createdAt, now)}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-muted">{a.appliance}</p>
          {same ? (
            <p className="tabular mt-2 text-[32px] font-semibold leading-none tracking-[-0.04em] text-ink">
              {inr(a.afterInr)}
            </p>
          ) : (
            <p className="tabular mt-2 flex items-center gap-2.5">
              <span className="text-[16px] text-muted line-through decoration-1">
                {inr(a.beforeInr)}
              </span>
              <Icon icon={ArrowRightIcon} size={16} className="text-muted" />
              <span className="text-[32px] font-semibold leading-none tracking-[-0.04em] text-ink">
                {inr(a.afterInr)}
              </span>
            </p>
          )}

          {!restock && (a.summary || (pending && fresh)) && (
            <div className="mt-3 rounded-2xl bg-pastel/60 px-3.5 py-2.5">
              {a.summary ? (
                <CallSummary a={a} />
              ) : (
                <>
                  <SummaryTitle />
                  <p className="mt-0.5 animate-pulse text-[13px] text-muted">
                    Summarising the call…
                  </p>
                </>
              )}
            </div>
          )}
          {!restock && rows.length > 0 && (
            <dl className="mt-2.5 grid grid-cols-[46px_1fr] gap-x-2 gap-y-1 text-[13px]">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {a.reasonQuote && (
            <p className="mt-2.5 border-l-2 border-signal/40 pl-2.5 text-[14px] leading-snug">
              “{a.reasonQuote}”
              {a.quoteEnglish && a.quoteEnglish !== a.reasonQuote && (
                <span className="mt-0.5 block text-[12px] text-muted">
                  {a.quoteEnglish}
                </span>
              )}
            </p>
          )}
          {restock && (
            <p className="mt-2 text-[13px] text-muted">
              The bill already went out. The toolbox needs restocking.
            </p>
          )}
          {pending && !restock && (
            <p className="mt-2.5 text-[12px] text-muted">
              {a.heldAt
                ? "No answer in time: the bill is on hold until you decide."
                : rules.demoAutoApproveSec > 0
                  ? `Demo mode: approves itself in ${Math.max(0, rules.demoAutoApproveSec - ageSec)}s`
                  : a.type === "discount" || a.type === "warranty"
                    ? `No answer in ${Math.round(rules.timeoutSec / 60)} min: the bill goes at the normal price`
                    : `No answer in ${Math.round(rules.timeoutSec / 60)} min: the bill stays on hold`}
            </p>
          )}
        </div>

        {pending ? (
          restock ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide("approved")}
              data-haptic="success"
              className="flex min-h-12 w-full items-center justify-center gap-2 border-t border-ink/[0.06] text-[15px] font-semibold text-signal transition active:bg-mist disabled:opacity-50"
            >
              <Icon icon={CheckIcon} size={17} /> Noted, will restock
            </button>
          ) : (
            <div className="grid grid-cols-2 border-t border-ink/[0.06]">
              <button
                type="button"
                disabled={busy}
                onClick={() => onDecide("rejected")}
                data-haptic="warning"
                className="flex min-h-12 items-center justify-center gap-1.5 border-r border-ink/[0.06] text-[15px] font-semibold text-danger transition active:bg-mist disabled:opacity-50"
              >
                <Icon icon={XIcon} size={16} /> Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onDecide("approved")}
                data-haptic="success"
                className="flex min-h-12 items-center justify-center gap-1.5 bg-signal text-[15px] font-semibold text-white transition active:bg-signal-deep disabled:opacity-50"
              >
                <Icon icon={CheckIcon} size={16} play={busy} /> Approve
              </button>
            </div>
          )
        ) : (
          <p
            className={cn(
              "border-t border-ink/[0.06] px-4 py-2.5 text-[13px] font-semibold",
              a.status === "approved"
                ? "text-done"
                : a.status === "rejected"
                  ? "text-danger"
                  : "text-muted",
            )}
          >
            {a.auto === "demo"
              ? "✓ Auto-approved (demo mode)"
              : a.auto === "timeout"
                ? "No answer · billed at the normal price"
                : a.status === "approved"
              ? restock
                ? "✓ Noted"
                : "✓ Approved"
              : a.status === "rejected"
                ? "✕ Rejected"
                : "Withdrawn by the technician"}
            {a.decidedAt ? ` · ${clock(a.decidedAt, now)}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Something FieldNote saw and logged while helping on camera: what it is, the picture,
 * and which job. Left side, like the technician's own messages.
 */
function FindingBubble({
  f,
  jobNumber,
  now,
}: {
  f: JobFinding;
  jobNumber: number;
  now: number;
}) {
  const [label, tone] = FINDING[f.kind] ?? FINDING.note;
  return (
    <div className="flex max-w-[min(88%,460px)] flex-col gap-1 self-start">
      <p className="px-1 text-[11px] font-semibold text-muted">
        FieldNote on camera · Job #{jobNumber} · {clock(f.at, now)}
      </p>
      <div className="flex gap-3 rounded-[20px] rounded-tl-md bg-white p-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
        {f.snapshotId && (
          <a
            href={`/api/snapshots/${f.snapshotId}`}
            target="_blank"
            rel="noreferrer"
            className="shrink-0"
            aria-label="Open the picture"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/snapshots/${f.snapshotId}`}
              alt={f.text}
              className="h-[72px] w-[96px] rounded-[14px] bg-mist object-cover"
              loading="lazy"
            />
          </a>
        )}
        <div className="min-w-0 py-0.5">
          <span
            className={cn(
              "inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold",
              tone,
            )}
          >
            {label}
          </span>
          <p className="mt-1 text-[14px] leading-snug">{f.text}</p>
          {f.partName && (
            <p className="mt-0.5 text-[12px] font-medium text-muted">
              Part: {f.partName}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A billed job, big enough to read at a glance: the total, what was billed, and one tap
 * to open the invoice as a PDF or share it with the customer.
 */
function BillCard({ jobId, number, appliance, bill, totalInr, customer }: { jobId: string; number: number; appliance: string; bill?: Bill; totalInr?: number; customer?: string }) {
  const total = bill?.totalInr ?? totalInr;
  const [copied, setCopied] = useState(false);
  const pin = usePin();
  const v = bill?.version ?? 1;
  const old = bill?.replaced;
  const link = () => `${location.origin}/i/${bill!.token}`;
  const share = async () => {
    if (!bill) return;
    const text = `Invoice for job #${number} · ${appliance}${total ? ` · ${inr(total)}` : ""}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Invoice · Job #${number}`, text, url: link() });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    // No share sheet (most desktops): copy the link, and offer WhatsApp.
    await navigator.clipboard?.writeText(link()).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };
  return (
    <div className="flex justify-center">
      <div className={cn("w-full max-w-[380px] overflow-hidden rounded-[22px] border bg-white shadow-[0_8px_24px_-14px_rgba(16,24,40,0.35)]", old ? "border-ink/10 opacity-70" : "border-done/20")}>
        <div className={cn("flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold", old ? "bg-mist text-muted" : "bg-done-bg text-done")}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5 10 17 19 7.5" />
          </svg>
          <span className="flex-1">
            {old ? `Bill v${v} · replaced by a newer bill` : v > 1 ? `New bill v${v} sent to the customer` : bill?.sent === false ? "Bill ready" : "Bill sent to the customer"}
          </span>
          <span className={old ? "text-muted" : "text-done/70"}>#{number}</span>
        </div>
        <div className="px-4 pb-4 pt-3">
          <p className="text-[13px] text-muted">{[customer, appliance].filter(Boolean).join(" · ")}</p>
          {v > 1 && bill?.added?.length ? (
            <p className="mt-1 inline-flex rounded-full bg-pastel px-2.5 py-0.5 text-[12px] font-semibold text-signal">Added: {bill.added.join(", ")}</p>
          ) : null}
          {total !== undefined && <p className="tabular mt-0.5 text-[40px] font-semibold leading-none tracking-[-0.04em] text-ink">{inr(total)}</p>}
          {bill && (
            <p className="mt-2 text-[14px] text-ink/80">
              {bill.items.join(" · ")}
              {bill.discountInr > 0 && <span className="text-done"> · {inr(bill.discountInr)} off</span>}
            </p>
          )}
          {bill && (
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <a
                href={`/i/${bill.token}?pdf=1`}
                target="_blank"
                rel="noopener"
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-ink text-[14px] font-semibold text-white transition active:scale-[0.98]"
              >
                <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                  <path d="M14 3v5h5M12 12v6M9 15l3 3 3-3" />
                </svg>
                Invoice PDF
              </a>
              <button
                type="button"
                onClick={() => void share()}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-pastel text-[14px] font-semibold text-signal transition active:scale-[0.98]"
              >
                <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
                </svg>
                {copied ? "Link copied" : "Share"}
              </button>
            </div>
          )}
          {bill && !old && bill.sent !== false && (
            <AddToBill jobId={jobId} headers={pinHeaders(pin)} className="mt-2" />
          )}
          {bill && copied && (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Invoice for job #${number}: ${link()}`)}`}
              target="_blank"
              rel="noopener"
              className="mt-2 block text-center text-[13px] font-semibold text-done"
            >
              Send on WhatsApp →
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
