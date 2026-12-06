"use client";

import { haptic } from "@/lib/haptics";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { applianceIcon } from "@/components/appliance";
import { GlassCard } from "@/components/glass";
import { Icon } from "@/components/Icon";
import { AudioLinesIcon } from "@/components/icons/audio-lines";
import { SparklesIcon } from "@/components/icons/sparkles";
import { SquarePenIcon } from "@/components/icons/square-pen";
import { XIcon } from "@/components/icons/x";
import { UsersIcon } from "@/components/icons/users";
import { Sheet } from "@/components/Sheet";
import { HoldToTalk } from "@/components/Walkie";
import { usePoll } from "@/hooks/usePoll";
import type { ApplianceType, JobStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { inLocation, locationLabel, useLocations } from "../location";
import { pinHeaders, usePin } from "../pin";
import { Avatar, Page, PageHeader } from "../ui";
import { matchesAll, SearchBar, searchWords } from "@/components/SearchBar";

interface BoardJob {
  id: string;
  number: number;
  technicianId: string;
  /** Helpers with the lead. */
  crew: string[];
  appliance: { type: ApplianceType; label: string; brand?: string; model?: string };
  area: string;
  status: JobStatus;
  complaint?: string;
  createdAt: string;
  customer: { name: string; isRepeat: boolean } | null;
}
interface BoardTech {
  id: string;
  name: string;
  languages: string[];
  team?: string;
  openJobs: number;
}

const STATUS: Record<JobStatus, [string, string]> = {
  assigned: ["Not started", "bg-mist text-muted"],
  in_progress: ["On it", "bg-pastel text-signal"],
  awaiting_approval: ["Needs you", "bg-offline-bg text-offline"],
  ready_to_close: ["Billing", "bg-pastel text-signal"],
  closed: ["Done", "bg-done-bg text-done"],
};
const ORDER: Record<JobStatus, number> = { awaiting_approval: 0, in_progress: 1, ready_to_close: 2, assigned: 3, closed: 4 };

const APPLIANCES: [ApplianceType, string][] = [
  ["ac", "AC"],
  ["refrigerator", "Fridge"],
  ["washing_machine", "Washer"],
];

type Filter = "all" | "needs" | "on" | "waiting";

type Form = {
  customerName: string;
  area: string;
  applianceType: ApplianceType | "";
  brand: string;
  complaint: string;
  /** The lead: owns the bill. */
  technicianId: string;
  /** Helpers going with the lead. */
  crew: string[];
};
const EMPTY: Form = { customerName: "", area: "", applianceType: "", brand: "", complaint: "", technicianId: "", crew: [] };
type Draft = Form & { key: string; model?: string; assignedBy: "said" | "auto" | "" };

const missingOf = (f: Form) =>
  !f.customerName.trim() ? "customer name" : !f.applianceType ? "appliance" : !f.complaint.trim() ? "problem" : !f.technicianId ? "technician" : null;

/** Upload what the supervisor said; get a draft per job back. */
async function parseVoice(pin: string, blob: Blob) {
  const body = new FormData();
  body.append("audio", blob, "jobs.wav");
  const res = await fetch("/api/dispatch/parse", { method: "POST", headers: { "x-supervisor-pin": pin }, body });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error ?? "Could not hear that");
  return j as { transcript: string; jobs: Omit<Draft, "key">[] };
}

/**
 * Dispatch. Voice mode: describe one job or a whole morning's worth; FieldNote drafts
 * each job, picks who goes when you don't say, and asks you to confirm before anything
 * is assigned. Or type one. A job can move to someone else until work starts.
 */
export default function Jobs() {
  const pin = usePin();
  const { data, reload } = usePoll<{ technicians: BoardTech[]; jobs: BoardJob[] }>("/api/dispatch", 3000, { headers: pinHeaders(pin) });
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState<BoardJob | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [review, setReview] = useState<{ transcript: string; drafts: Draft[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const { location } = useLocations();
  const everyone = data?.technicians ?? [];
  // Only the people and jobs at the location you're looking at (a job shows if anyone on it works there).
  const techs = everyone.filter((t) => inLocation(location, t.team));
  const here = new Set(techs.map((t) => t.id));
  const jobs = (data?.jobs ?? []).filter((j) => location === "all" || [j.technicianId, ...(j.crew ?? [])].some((id) => here.has(id)));
  const nameOf = (id: string) => everyone.find((t) => t.id === id)?.name ?? "someone";
  // Search: customer, problem, job number, appliance, area or who's on it.
  const words = searchWords(query);
  const found = (j: BoardJob) =>
    matchesAll(words, j.customer?.name, j.complaint, `#${j.number}`, j.appliance.brand, j.appliance.label, j.appliance.model, j.area, ...[j.technicianId, ...(j.crew ?? [])].map(nameOf));
  const allOpen = jobs.filter((j) => j.status !== "closed");
  const open = allOpen.filter(found);
  const done = jobs.filter((j) => j.status === "closed" && found(j));

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 5000);
  };

  // Voice mode: every recording adds to the drafts waiting for confirmation.
  const heard = async (blob: Blob) => {
    const r = await parseVoice(pin, blob);
    if (!r.jobs.length) throw new Error("Didn't hear a job. Say who, where and what's wrong.");
    const drafts = r.jobs.map((d, i) => ({ ...d, key: `${Date.now()}-${i}` }));
    setReview((prev) => ({
      transcript: [prev?.transcript, r.transcript].filter(Boolean).join(" … "),
      drafts: [...(prev?.drafts ?? []), ...drafts],
    }));
  };

  const assign = async (drafts: Form[]) => {
    const res = await fetch("/api/dispatch", { method: "POST", headers: pinHeaders(pin), body: JSON.stringify({ jobs: drafts }) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error ?? "Could not assign");
    await reload();
    const who = [...new Set(drafts.flatMap((d) => [d.technicianId, ...(d.crew ?? [])]).map(nameOf))];
    flash(`${drafts.length} job${drafts.length > 1 ? "s" : ""} assigned. On ${who.join(" and ")}'s phone${who.length > 1 ? "s" : ""} now.`);
  };

  const saveCrew = async (job: BoardJob, technicianId: string, crew: string[]) => {
    const res = await fetch(`/api/dispatch/${job.id}`, { method: "PATCH", headers: pinHeaders(pin), body: JSON.stringify({ technicianId, crew }) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error ?? "Could not change who goes");
    const names = [technicianId, ...crew].map(nameOf);
    flash(`Job #${job.number}: ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]} on it now.`);
    setMoving(null);
    await reload();
  };

  // Quick filters: what needs you, what's moving, what hasn't started.
  const FILTERS: { id: Filter; label: string; match: (j: BoardJob) => boolean }[] = [
    { id: "all", label: "All open", match: () => true },
    { id: "needs", label: "Needs you", match: (j) => j.status === "awaiting_approval" },
    { id: "on", label: "On it", match: (j) => j.status === "in_progress" || j.status === "ready_to_close" },
    { id: "waiting", label: "Not started", match: (j) => j.status === "assigned" },
  ];
  const shown = open.filter(FILTERS.find((f) => f.id === filter)!.match);
  // Technicians with something to show first, busiest first; free people at the end.
  const groups = techs
    .map((t) => ({
      t,
      jobs: shown
        .filter((j) => j.technicianId === t.id || j.crew?.includes(t.id))
        .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.number - b.number),
      open: open.filter((j) => j.technicianId === t.id || j.crew?.includes(t.id)).length,
    }))
    .sort((a, b) => b.jobs.length - a.jobs.length || b.open - a.open || a.t.name.localeCompare(b.t.name));
  const busy = groups.filter((g) => g.jobs.length);
  const free = filter === "all" && !words.length ? groups.filter((g) => !g.open) : [];

  return (
    <Page wide>
      <PageHeader
        title="Jobs"
        sub={`${location === "all" ? "" : `${locationLabel(location)} · `}${allOpen.length} open · ${jobs.length - allOpen.length} done`}
        actions={
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ink/10 bg-white px-4 text-[14px] font-semibold text-ink transition active:scale-[0.98]"
          >
            <Icon icon={SquarePenIcon} size={16} />
            <span className="hidden sm:inline">Type a job</span>
            <span className="sm:hidden">Type</span>
          </button>
        }
      />

      {/* Voice mode */}
      <div className="mt-6 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#1C2A5C] via-[#2447B8] to-[#3370F7] p-5 text-white shadow-[0_24px_48px_-24px_rgba(36,71,184,0.8)] md:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15">
            <Icon icon={AudioLinesIcon} size={20} play />
          </span>
          <div className="min-w-0">
            <p className="text-[18px] font-semibold tracking-[-0.01em]">Say the jobs</p>
            <p className="text-[14px] leading-snug text-white/75">
              One job or the whole morning, in Telugu, Hindi or English. FieldNote drafts each one and picks who goes if you don&apos;t say. Nothing is assigned until you confirm.
            </p>
          </div>
        </div>
        <p className="mt-3 rounded-2xl bg-white/10 px-3.5 py-2.5 text-[13px] leading-snug text-white/85">
          “Lakshmi garu, fridge cooling ledu, MVP Colony, Ravi ki ivvu. Inka Venkat gari washing machine drain avvatledu, Dwaraka Nagar.”
        </p>
        <HoldToTalk className="mt-4 w-full bg-white !text-signal shadow-none" size="lg" maxSec={60} label="Hold and describe the jobs" onRecorded={heard} />
      </div>

      <AnimatePresence>
        {notice && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-4 rounded-2xl bg-done-bg px-4 py-3 text-[14px] font-semibold text-done"
            role="status"
          >
            {notice}
          </motion.p>
        )}
      </AnimatePresence>

      <SearchBar className="mt-6" value={query} onChange={setQuery} placeholder="Search customer, job #, appliance, area, technician" label="Search jobs" />

      {/* Filters */}
      <div role="tablist" aria-label="Show" className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => {
          const count = open.filter(f.match).length;
          const on = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={on}
              data-haptic="select"
              onClick={() => setFilter(f.id)}
              className={cn(
                "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition active:scale-[0.97]",
                on ? "bg-ink text-white" : "border border-ink/10 bg-white text-ink/75 hover:text-ink",
                f.id === "needs" && count > 0 && !on && "border-offline/30 text-offline",
              )}
            >
              {f.label}
              <span className={cn("tabular-nums", on ? "text-white/60" : "text-muted")}>{count}</span>
            </button>
          );
        })}
      </div>

      {!data && <GlassCard className="mt-4 p-6 text-center text-sm text-muted">Loading jobs…</GlassCard>}
      {data && !busy.length && (
        <GlassCard className="mt-4 p-6 text-center text-sm text-muted">
          {words.length ? `No jobs match “${query.trim()}”.` : filter === "all" ? "No open jobs. Say or type one above." : "Nothing here right now."}
        </GlassCard>
      )}

      {/* One list, grouped by who's on it */}
      <div className="mt-4 flex flex-col gap-4">
        {busy.map(({ t, jobs: mine, open: count }) => (
          <GlassCard key={t.id} className="overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-ink/[0.06] px-4 py-3">
              <Avatar id={t.id} name={t.name} size={30} />
              <span className="text-[15px] font-semibold tracking-[-0.01em]">{t.name}</span>
              <span className="text-[13px] text-muted">
                {count} open{location === "all" && t.team ? ` · ${t.team}` : ""}
              </span>
            </div>
            <div className="divide-y divide-ink/[0.05]">
              {mine.map((j) => (
                <JobRow
                  key={j.id}
                  j={j}
                  crewNote={j.technicianId === t.id ? (j.crew?.length ? `with ${j.crew.map(nameOf).join(" & ")}` : undefined) : `helping ${nameOf(j.technicianId)}`}
                  helping={j.technicianId !== t.id}
                  onMove={() => setMoving(j)}
                  moveLabel={j.status === "assigned" ? "Move" : "Crew"}
                />
              ))}
            </div>
          </GlassCard>
        ))}
      </div>

      {free.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-2 px-1 text-[13px] text-muted">
          <span className="font-semibold">Free now:</span>
          {free.map(({ t }) => (
            <span key={t.id} className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-1 pr-3 font-semibold text-ink/80">
              <Avatar id={t.id} name={t.name} size={20} />
              {t.name}
            </span>
          ))}
        </p>
      )}

      {!!done.length && (
        <section className="mt-8">
          <button type="button" onClick={() => setShowDone((v) => !v)} className="min-h-11 px-1 text-[13px] font-semibold text-muted">
            {showDone ? "Hide" : "Show"} {done.length} done
          </button>
          {showDone && (
            <GlassCard className="mt-1 divide-y divide-ink/[0.05] overflow-hidden">
              {done.map((j) => (
                <JobRow key={j.id} j={j} who={[j.technicianId, ...(j.crew ?? [])].map(nameOf).join(" & ")} />
              ))}
            </GlassCard>
          )}
        </section>
      )}

      <NewJobSheet
        open={creating}
        techs={techs}
        pin={pin}
        onClose={() => setCreating(false)}
        onSubmit={async (f) => {
          await assign([f]);
          setCreating(false);
        }}
      />

      <ReviewSheet
        review={review}
        techs={techs}
        pin={pin}
        onChange={(drafts) => setReview((r) => (r ? { ...r, drafts } : r))}
        onMore={heard}
        onClose={() => setReview(null)}
        onConfirm={async (drafts) => {
          await assign(drafts);
          setReview(null);
        }}
      />

      <CrewSheet job={moving} techs={techs} onClose={() => setMoving(null)} onSave={saveCrew} />
    </Page>
  );
}

/**
 * One job as a row: what's wrong and for whom on the left, the appliance and place in the
 * middle (desktop), where it stands and who can move it on the right. Nothing truncated on
 * desktop; on a phone the middle folds under the customer.
 */
function JobRow({
  j,
  onMove,
  moveLabel = "Move",
  who,
  crewNote,
  helping,
}: {
  j: BoardJob;
  onMove?: () => void;
  moveLabel?: string;
  who?: string;
  /** "with Imran" under the lead, "helping Ravi" under a helper. */
  crewNote?: string;
  helping?: boolean;
}) {
  const [text, cls] = STATUS[j.status];
  const brand = [j.appliance.brand, j.appliance.label].filter(Boolean).join(" ");
  return (
    <div className={cn("flex items-center gap-3 px-4 py-3 transition hover:bg-mist/50 md:grid md:grid-cols-[2.5rem_minmax(0,1.5fr)_minmax(0,1fr)_7.5rem_5rem] md:gap-4", helping && "opacity-75")}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pastel text-signal">
        <Icon icon={applianceIcon(j.appliance.type)} size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold tracking-[-0.01em]">{j.customer?.name ?? "Customer"}</span>
          {j.customer?.isRepeat && <span className="text-[11px] font-semibold text-muted">Repeat</span>}
        </p>
        {j.complaint && <p className="text-[13px] leading-snug text-ink/70">{j.complaint}</p>}
        {/* phones: the appliance and place fold in here */}
        <p className="text-[12px] text-muted md:hidden">
          #{j.number} · {brand} · {j.area}
          {who ? ` · ${who}` : ""}
        </p>
        {crewNote && (
          <p className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-signal">
            <Icon icon={UsersIcon} size={13} />
            {crewNote}
          </p>
        )}
      </div>
      <div className="hidden min-w-0 md:block">
        <p className="text-[14px] font-medium">{brand}</p>
        <p className="text-[12px] text-muted">
          #{j.number} · {j.area}
          {who ? ` · ${who}` : ""}
        </p>
      </div>
      <span className={cn("hidden w-fit rounded-full px-2.5 py-1 text-[12px] font-semibold md:inline-block", cls)}>{text}</span>
      <div className="flex shrink-0 flex-col items-end gap-1.5 md:items-stretch">
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold md:hidden", cls)}>{text}</span>
        {onMove ? (
          <button
            type="button"
            onClick={onMove}
            className="min-h-9 rounded-full border border-ink/10 bg-white px-3.5 text-[13px] font-semibold text-ink transition hover:border-ink/20 active:scale-[0.97]"
          >
            {moveLabel}
          </button>
        ) : (
          <span className="hidden md:block" />
        )}
      </div>
    </div>
  );
}

/**
 * The confirmation step for voice mode: every job FieldNote heard, who it would go to
 * and why. Change who goes with one tap, fix or drop a job, add more by voice, then
 * assign them all at once.
 */
function ReviewSheet({
  review,
  techs,
  pin,
  onChange,
  onMore,
  onClose,
  onConfirm,
}: {
  review: { transcript: string; drafts: Draft[] } | null;
  techs: BoardTech[];
  pin: string;
  onChange: (d: Draft[]) => void;
  onMore: (blob: Blob) => Promise<void>;
  onClose: () => void;
  onConfirm: (d: Draft[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drafts = review?.drafts ?? [];
  const incomplete = drafts.filter((d) => missingOf(d)).length;
  const set = (key: string, patch: Partial<Draft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const load = (id: string) => (techs.find((t) => t.id === id)?.openJobs ?? 0) + drafts.filter((d) => d.technicianId === id || d.crew?.includes(id)).length;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(drafts);
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not assign");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Sheet
        open={!!review && !editing}
        onClose={onClose}
        label="Confirm jobs"
        title={drafts.length ? `Assign ${drafts.length} job${drafts.length > 1 ? "s" : ""}?` : "No jobs left"}
        subtitle="Check who goes where. Nothing is sent until you confirm."
      >
        {review?.transcript && (
          <p className="flex items-start gap-2 rounded-2xl bg-mist/80 px-3.5 py-2.5 text-[13px] leading-snug text-ink/80">
            <Icon icon={SparklesIcon} size={14} className="mt-0.5 shrink-0 text-signal" />
            <span>
              <span className="font-semibold text-ink">You said</span> “{review.transcript}”
            </span>
          </p>
        )}

        {drafts.map((d, i) => {
          const missing = missingOf(d);
          return (
            <div key={d.key} className={cn("rounded-[22px] border bg-white p-3.5", missing ? "border-offline/40" : "border-ink/[0.08]")}>
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pastel text-signal">
                  <Icon icon={d.applianceType ? applianceIcon(d.applianceType) : SquarePenIcon} size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-muted">Job {i + 1}</p>
                  <p className="font-semibold leading-tight tracking-[-0.01em]">
                    {d.customerName || "No name"} · {d.area || "No area"}
                  </p>
                  <p className="mt-0.5 text-[13px] leading-snug text-ink/75">
                    {[d.brand, APPLIANCES.find(([t]) => t === d.applianceType)?.[1]].filter(Boolean).join(" ") || "Appliance?"} · {d.complaint || "Problem?"}
                  </p>
                </div>
                <button type="button" onClick={() => onChange(drafts.filter((x) => x.key !== d.key))} aria-label={`Remove job ${i + 1}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-mist">
                  <Icon icon={XIcon} size={16} />
                </button>
              </div>

              <p className="mb-1.5 mt-3 text-[12px] font-semibold text-muted">
                Goes to{d.assignedBy === "auto" ? " · FieldNote picked the least busy" : d.assignedBy === "said" ? " · as you said" : ""}
              </p>
              <CrewPicker
                techs={techs}
                lead={d.technicianId}
                crew={d.crew ?? []}
                count={load}
                label={`job ${i + 1}`}
                size="sm"
                onChange={(technicianId, crew) => set(d.key, { technicianId, crew, assignedBy: "said" })}
              />

              <div className="mt-3 flex items-center justify-between gap-2">
                <p className={cn("text-[12px] font-semibold", missing ? "text-offline" : "text-done")}>{missing ? `Needs the ${missing}` : "Ready"}</p>
                <button type="button" onClick={() => setEditing(d)} className="min-h-9 rounded-full bg-mist px-3.5 text-[13px] font-semibold text-ink">
                  Edit
                </button>
              </div>
            </div>
          );
        })}

        <HoldToTalk className="w-full" maxSec={60} label="Hold to add more jobs" onRecorded={onMore} />

        <div className="sticky bottom-0 -mx-1 flex flex-col gap-2 bg-gradient-to-t from-white via-white to-white/0 px-1 pb-1 pt-3">
          {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
          <button
            type="button"
            disabled={!drafts.length || !!incomplete || busy}
            onClick={confirm}
            className="min-h-13 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none"
          >
            {busy ? "Assigning…" : incomplete ? `Fix ${incomplete} job${incomplete > 1 ? "s" : ""} first` : `Confirm and assign ${drafts.length}`}
          </button>
          <button type="button" onClick={onClose} className="min-h-10 text-[14px] font-semibold text-muted">
            Cancel, assign nothing
          </button>
        </div>
      </Sheet>

      <NewJobSheet
        open={!!editing}
        initial={editing ?? undefined}
        title="Edit job"
        submitLabel="Save"
        techs={techs}
        pin={pin}
        onClose={() => setEditing(null)}
        onSubmit={async (f) => {
          if (editing) set(editing.key, { ...f, assignedBy: f.technicianId === editing.technicianId && f.crew.join() === (editing.crew ?? []).join() ? editing.assignedBy : "said" });
          setEditing(null);
        }}
      />
    </>
  );
}

function NewJobSheet({
  open,
  initial,
  title = "New job",
  submitLabel,
  techs,
  pin,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial?: Form;
  title?: string;
  submitLabel?: string;
  techs: BoardTech[];
  pin: string;
  onClose: () => void;
  onSubmit: (f: Form) => Promise<void>;
}) {
  // Re-key on open so an edit starts from the draft it edits.
  return open ? <JobForm key={JSON.stringify(initial ?? "")} {...{ initial, title, submitLabel, techs, pin, onClose, onSubmit }} /> : <Sheet open={false} onClose={onClose}>{null}</Sheet>;
}

function JobForm({
  initial,
  title,
  submitLabel,
  techs,
  pin,
  onClose,
  onSubmit,
}: {
  initial?: Form;
  title: string;
  submitLabel?: string;
  techs: BoardTech[];
  pin: string;
  onClose: () => void;
  onSubmit: (f: Form) => Promise<void>;
}) {
  const [f, setF] = useState<Form>(() => ({ ...EMPTY, ...(initial ?? {}), crew: initial?.crew ?? [] }));
  const [heard, setHeard] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  // Say it: fills whatever it heard of the first job; what's typed stays unless it heard something new.
  const fill = async (blob: Blob) => {
    setError(null);
    const r = await parseVoice(pin, blob);
    const p = r.jobs[0];
    if (!p) throw new Error("Didn't hear a job");
    setF((x) => ({
      customerName: p.customerName || x.customerName,
      area: p.area || x.area,
      applianceType: p.applianceType || x.applianceType,
      brand: p.brand || x.brand,
      complaint: p.complaint || x.complaint,
      technicianId: (p.assignedBy === "said" && p.technicianId) || x.technicianId || p.technicianId,
      crew: p.crew?.length ? p.crew : x.crew,
    }));
    setHeard(r.transcript || null);
  };

  const missing = missingOf(f);
  const tech = techs.find((t) => t.id === f.technicianId);
  const submit = async () => {
    if (missing) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(f);
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not save");
      setBusy(false);
    }
  };

  const field = "w-full rounded-2xl border border-ink/10 bg-white px-4 py-3 text-[16px] outline-none transition focus:border-signal";

  return (
    <Sheet open onClose={onClose} label={title} title={title} subtitle="Say it, or fill it in">
      <HoldToTalk className="w-full" label="Hold and say the job" onRecorded={fill} />
      {heard && (
        <p className="flex items-start gap-2 rounded-2xl bg-pastel/70 px-3.5 py-2.5 text-[13px] leading-snug text-ink/80">
          <Icon icon={SparklesIcon} size={14} className="mt-0.5 shrink-0 text-signal" />
          <span>Heard “{heard}”. Check the details below.</span>
        </p>
      )}

      <label className="mt-1 flex flex-col gap-1.5">
        <span className="px-1 text-[12px] font-semibold text-muted">Customer</span>
        <input className={field} value={f.customerName} onChange={(e) => set("customerName", e.target.value)} placeholder="Name" autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="px-1 text-[12px] font-semibold text-muted">Area</span>
        <input className={field} value={f.area} onChange={(e) => set("area", e.target.value)} placeholder="e.g. MVP Colony" autoComplete="off" />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-[12px] font-semibold text-muted">Appliance</span>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Appliance">
          {APPLIANCES.map(([type, label]) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={f.applianceType === type}
              onClick={() => set("applianceType", type)}
              className={cn(
                "flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border text-[14px] font-semibold transition",
                f.applianceType === type ? "border-signal bg-pastel text-signal" : "border-ink/10 bg-white text-ink",
              )}
            >
              <Icon icon={applianceIcon(type)} size={16} />
              {label}
            </button>
          ))}
        </div>
        <input className={field} value={f.brand} onChange={(e) => set("brand", e.target.value)} placeholder="Brand (optional)" autoComplete="off" />
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="px-1 text-[12px] font-semibold text-muted">Problem</span>
        <textarea className={cn(field, "min-h-20 resize-none")} value={f.complaint} onChange={(e) => set("complaint", e.target.value)} placeholder="What the customer said" />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-[12px] font-semibold text-muted">Who goes · tap two or more to send a crew</span>
        <CrewPicker
          techs={techs}
          lead={f.technicianId}
          crew={f.crew}
          count={(id) => techs.find((t) => t.id === id)?.openJobs ?? 0}
          label="this job"
          onChange={(technicianId, crew) => setF((x) => ({ ...x, technicianId, crew }))}
        />
      </div>

      <div className="sticky bottom-0 -mx-1 mt-1 flex flex-col gap-2 bg-gradient-to-t from-white via-white to-white/0 px-1 pb-1 pt-3">
        {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
        <button
          type="button"
          disabled={!!missing || busy}
          onClick={submit}
          className="min-h-13 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none"
        >
          {busy ? "Saving…" : missing ? `Add the ${missing}` : (submitLabel ?? `Give to ${[tech?.name, ...f.crew.map((id) => techs.find((t) => t.id === id)?.name)].filter(Boolean).join(" & ")}`)}
        </button>
      </div>
    </Sheet>
  );
}

/**
 * Who goes: tap people to add or drop them. With two or more, one is the lead (bills the
 * job and closes it out); the first picked leads until you choose another.
 */
function CrewPicker({
  techs,
  lead,
  crew,
  count,
  label,
  size = "md",
  lockLead,
  onChange,
}: {
  techs: BoardTech[];
  lead: string;
  crew: string[];
  count: (id: string) => number;
  label: string;
  size?: "sm" | "md";
  /** Work has started: the lead stays, helpers can still change. */
  lockLead?: boolean;
  onChange: (lead: string, crew: string[]) => void;
}) {
  const picked = [lead, ...crew].filter(Boolean);
  const toggle = (id: string) => {
    if (!picked.includes(id)) return lead ? onChange(lead, [...crew, id]) : onChange(id, crew);
    if (id !== lead) return onChange(lead, crew.filter((c) => c !== id));
    if (lockLead) return;
    // Dropping the lead: the next person picked leads.
    onChange(crew[0] ?? "", crew.slice(1));
  };
  const sm = size === "sm";
  return (
    <div className="flex flex-col gap-2">
      <div className={cn("flex flex-wrap", sm ? "gap-1.5" : "gap-2")} role="group" aria-label={`Who goes on ${label}`}>
        {techs.map((t) => {
          const on = picked.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={lockLead && t.id === lead}
              onClick={() => toggle(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border py-1 pl-1 font-semibold transition disabled:opacity-100",
                sm ? "min-h-10 pr-3 text-[13px]" : "min-h-11 pr-4 text-[14px]",
                on ? "border-signal bg-pastel text-signal" : "border-ink/10 bg-white text-ink",
              )}
            >
              <Avatar id={t.id} name={t.name} size={sm ? 28 : 32} />
              {t.name}
              <span className="font-medium text-muted">{sm ? count(t.id) : count(t.id) ? `${count(t.id)} open` : "free"}</span>
            </button>
          );
        })}
      </div>
      {picked.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-mist/70 px-3 py-2" role="radiogroup" aria-label={`Lead on ${label}`}>
          <span className="mr-1 text-[12px] font-semibold text-muted">Lead, bills the job:</span>
          {picked.map((id) => {
            const t = techs.find((x) => x.id === id);
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={id === lead}
                disabled={lockLead && id !== lead}
                onClick={() => !lockLead && onChange(id, picked.filter((x) => x !== id))}
                className={cn(
                  "min-h-9 rounded-full px-3 text-[13px] font-semibold transition disabled:opacity-50",
                  id === lead ? "bg-ink text-white" : "border border-ink/10 bg-white text-ink",
                )}
              >
                {t?.name ?? id}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Change who's on a job: before work starts, anyone (including the lead); once it has
 * started, send helpers or call them back, but the lead keeps the bill.
 */
function CrewSheet({
  job,
  techs,
  onClose,
  onSave,
}: {
  job: BoardJob | null;
  techs: BoardTech[];
  onClose: () => void;
  onSave: (job: BoardJob, lead: string, crew: string[]) => Promise<void>;
}) {
  return job ? <CrewForm key={job.id} job={job} techs={techs} onClose={onClose} onSave={onSave} /> : <Sheet open={false} onClose={onClose}>{null}</Sheet>;
}

function CrewForm({ job, techs, onClose, onSave }: { job: BoardJob; techs: BoardTech[]; onClose: () => void; onSave: (job: BoardJob, lead: string, crew: string[]) => Promise<void> }) {
  const [lead, setLead] = useState(job.technicianId);
  const [crew, setCrew] = useState(job.crew ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = job.status !== "assigned";
  const changed = lead !== job.technicianId || crew.join() !== (job.crew ?? []).join();
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(job, lead, crew);
    } catch (e) {
      haptic("error");
      setError(e instanceof Error ? e.message : "Could not save");
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label="Who goes"
      title={`Who's on job #${job.number}`}
      subtitle={`${job.customer?.name ?? "Customer"} · ${job.appliance.label} · ${job.area}`}
    >
      <CrewPicker
        techs={techs}
        lead={lead}
        crew={crew}
        count={(id) => techs.find((t) => t.id === id)?.openJobs ?? 0}
        label={`job ${job.number}`}
        lockLead={started}
        onChange={(l, c) => {
          setLead(l);
          setCrew(c);
        }}
      />
      <p className="px-1 text-[13px] leading-snug text-muted">
        {started
          ? "Work has started, so the lead keeps the bill. Send someone to help, or call a helper back."
          : "Everyone picked sees the job on their phone and hears every voice note about it, in their own language."}
      </p>
      {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
      <button
        type="button"
        disabled={!changed || !lead || busy}
        onClick={save}
        className="min-h-13 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none"
      >
        {busy ? "Saving…" : changed ? "Save" : "No change"}
      </button>
    </Sheet>
  );
}
