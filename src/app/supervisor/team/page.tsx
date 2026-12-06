"use client";

import { haptic } from "@/lib/haptics";
import Link from "next/link";
import { useEffect, useState } from "react";
import { GlassCard } from "@/components/glass";
import { Icon } from "@/components/Icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { ChevronRightIcon } from "@/components/icons/chevron-right";
import { MessageCircleIcon } from "@/components/icons/message-circle";
import { SparklesIcon } from "@/components/icons/sparkles";
import { SquarePenIcon } from "@/components/icons/square-pen";
import { WrenchIcon } from "@/components/icons/wrench";
import { RadioDot, Sheet } from "@/components/Sheet";
import { HoldToTalk } from "@/components/Walkie";
import { usePoll } from "@/hooks/usePoll";
import type { combinedView } from "@/lib/toolbox";
import type { VoiceMessage } from "@/lib/types";
import { inr } from "@/lib/util";
import { broadcastTeam, isBroadcast, teamTarget } from "@/lib/broadcast";
import { LANGUAGES } from "@/lib/languages";
import { langName } from "@/lib/team-lang";
import { cn } from "@/lib/utils";
import { LanguageSheet, useSupervisorLang } from "../lang";
import { inLocation, useLocations } from "../location";
import { pinHeaders, usePin } from "../pin";
import { Avatar, Page, PageHeader, TalkAvatar, useTalk } from "../ui";
import { matchesAll, SearchBar, searchWords } from "@/components/SearchBar";

interface TeamMember {
  id: string;
  name: string;
  /** Location. */
  team: string;
  languages: string[];
  phone: string;
  toolboxId: string;
  toolbox: string | null;
  jobsLeft: number;
  jobsDone: number;
  job: {
    id: string;
    number: number;
    appliance: string;
    area: string;
    status: string;
    customer: string | null;
  } | null;
}

type ToolboxSummary = Awaited<ReturnType<typeof combinedView>>["toolboxes"][number];

interface Toolbox {
  id: string;
  name: string;
  /** Location it's kept at. */
  area?: string;
  crew: string[];
}

const STATUS: Record<string, [string, string]> = {
  awaiting_approval: ["Needs you", "bg-offline-bg text-offline"],
  in_progress: ["On a job", "bg-pastel text-signal"],
  assigned: ["Heading out", "bg-mist text-muted"],
};

/**
 * The team as a live space: everyone's face, hold one to talk to that person, or hold
 * the big button to talk to everyone. Below, the contacts.
 */
export default function Team() {
  const pin = usePin();
  const { location } = useLocations();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [editingMe, setEditingMe] = useState(false);
  const [query, setQuery] = useState("");
  const me = useSupervisorMe();
  const { data: boxData } = usePoll<{ toolboxes: ToolboxSummary[] }>(`/api/toolbox?team=${encodeURIComponent(location)}`, 5000, { headers: pinHeaders(pin) });
  const boxes = boxData?.toolboxes ?? [];
  const { data: team, reload: reloadTeam } = usePoll<{
    team: TeamMember[];
    toolboxes: Toolbox[];
    locations: { name: string; people: number }[];
  }>("/api/team", 2500, { headers: pinHeaders(pin) });
  const { data: msgs, reload: reloadMsgs } = usePoll<{
    messages: VoiceMessage[];
  }>("/api/messages", 2000, { headers: pinHeaders(pin) });
  // "Latest in the space": a paragraph FieldNote writes (cached on the server until something changes).
  const { data: summary, reload: reloadSummary } = usePoll<{
    text: string;
    at: number;
    by: "ai" | "plain";
  }>(`/api/team/summary?team=${encodeURIComponent(location)}`, 20_000, { headers: pinHeaders(pin) });
  const [showMsgs, setShowMsgs] = useState(false);
  const talk = useTalk(() => Promise.all([reloadMsgs(), reloadTeam(), reloadSummary()]));
  const [myLang] = useSupervisorLang();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  // The people at the location being looked at (everyone, for all locations).
  const members = (team?.team ?? []).filter((t) => inLocation(location, t.team));
  const here = new Set(members.map((t) => t.id));
  const messages = (msgs?.messages ?? []).filter(
    (m) => here.has(m.technicianId) || m.technicianId === "all" || (location === "all" ? isBroadcast(m.technicianId) : m.technicianId === teamTarget(location)),
  );
  const onJob = members.filter(
    (m) => m.job && m.job.status !== "assigned",
  ).length;
  const words = searchWords(query);
  const contacts = members.filter((t) =>
    matchesAll(words, t.name, t.phone, t.team, t.toolbox, ...t.languages.map(langName), t.job && `#${t.job.number}`, t.job?.customer, t.job?.appliance, t.job?.area),
  );
  const lastFrom = (id: string) =>
    [...messages].reverse().find((m) => m.technicianId === id);
  const recent = messages.slice(-3).reverse();

  return (
    <Page>
      <PageHeader
        title="Team"
        sub={`${members.length} ${members.length === 1 ? "technician" : "technicians"} · ${onJob} on a job now`}
        actions={
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal px-4 text-[14px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(51,112,247,0.8)] transition active:scale-[0.98]"
          >
            <span aria-hidden className="text-[18px] leading-none">
              +
            </span>{" "}
            Add<span className="hidden sm:inline"> person</span>
          </button>
        }
      />

      {/* The space */}
      <GlassCard strong className="mt-6 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <div>
            <p className="text-[17px] font-semibold tracking-[-0.01em]">
              {location === "all" ? "Team space · all locations" : `${location} team space`}
            </p>
            <p className="text-[13px] text-muted">
              Hold a face to talk to them. Let go to send.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#E5484D]/10 px-2.5 py-1 text-[12px] font-semibold text-[#C7363B]">
            <span
              className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E5484D]"
              aria-hidden
            />
            Live
          </span>
        </div>

        <div className="grid grid-cols-4 justify-items-center gap-y-4 px-3 py-5 sm:grid-cols-5">
          <div className="flex w-[76px] flex-col items-center gap-1.5">
            <span className="grid place-items-center rounded-full bg-ink/[0.08] p-1">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-b from-[#2E3448] to-ink text-[22px] font-semibold text-white">
                You
              </span>
            </span>
            <p className="max-w-full truncate text-[12px] font-semibold leading-tight">
              {me.data?.name ?? "Supervisor"}
            </p>
            <p className="-mt-1 inline-flex items-center gap-1 text-[11px] leading-tight text-signal">
              Host
            </p>
          </div>
          {members.map((t) => {
            const last = lastFrom(t.id);
            return (
              <TalkAvatar
                key={t.id}
                target={{ id: t.id, name: t.name, jobId: t.job?.id }}
                fresh={last?.from === "technician"}
                speaking={
                  last?.from === "technician" &&
                  now - Date.parse(last.createdAt) < 60_000
                }
                sub={t.job ? (STATUS[t.job.status]?.[0] ?? "On a job") : "Free"}
                onRecorded={talk.send({
                  id: t.id,
                  name: t.name,
                  jobId: t.job?.id,
                })}
              />
            );
          })}
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex w-[76px] flex-col items-center gap-1.5"
            aria-label="Add a person to the team"
          >
            <span className="grid place-items-center rounded-full border-2 border-dashed border-ink/15 p-1">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-mist text-[28px] font-light text-signal">
                +
              </span>
            </span>
            <p className="text-[12px] font-semibold leading-tight">Add</p>
            <p className="-mt-1 text-[11px] leading-tight text-muted">
              New person
            </p>
          </button>
        </div>

        {(summary || recent.length > 0) && (
          <div className="mx-4 mb-4 rounded-2xl bg-mist/70 px-4 py-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <Icon icon={SparklesIcon} size={12} className="text-signal" />
              Latest in the space
              {summary && (
                <span className="font-medium">
                  · {summary.by === "ai" ? "FieldNote" : "summary"}, {ago(summary.at, now)}
                </span>
              )}
            </p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink/90">
              {summary?.text ?? "Writing a summary…"}
            </p>
            {recent.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMsgs((v) => !v)}
                aria-expanded={showMsgs}
                className="mt-1.5 min-h-8 text-[12px] font-semibold text-signal"
              >
                {showMsgs ? "Hide the messages" : `See the last ${recent.length} message${recent.length > 1 ? "s" : ""}`}
              </button>
            )}
            {showMsgs &&
              recent.map((m) => {
                const to =
                  isBroadcast(m.technicianId)
                    ? (broadcastTeam(m.technicianId) ?? "Everyone")
                    : members.find((t) => t.id === m.technicianId)?.name;
                return (
                  <Link
                    key={m.id}
                    href={`/supervisor?c=${m.technicianId}`}
                    className="flex min-h-9 items-center gap-2 rounded-xl px-1 text-[13px] hover:bg-white/70"
                  >
                    <span className="shrink-0 font-semibold">
                      {m.from === "supervisor" ? `You → ${to}` : m.fromName}
                    </span>
                    <span className="truncate text-muted">
                      {m.english || m.transcript || "Voice message"}
                    </span>
                  </Link>
                );
              })}
          </div>
        )}

        <div className="border-t border-ink/[0.06] bg-white/60 px-4 py-4">
          <HoldToTalk
            className="w-full"
            size="lg"
            label={location === "all" ? "Hold to talk to everyone" : `Hold to talk to the ${location} team`}
            onRecorded={talk.send({ id: teamTarget(location), name: location === "all" ? "everyone" : `the ${location} team` })}
          />
          <p className="mt-2 text-center text-[12px] text-muted">
            Stock alerts, schedule changes, safety notes. FieldNote adds what
            matters to each open job.
          </p>
        </div>
      </GlassCard>

      {/* Contacts */}
      <div className="mb-2 mt-8 flex flex-col gap-2 px-1 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-[13px] font-semibold text-muted">Contacts</h2>
        <SearchBar className="sm:w-80" value={query} onChange={setQuery} placeholder="Search name, phone, job, toolbox" label="Search contacts" />
      </div>
      <GlassCard className="divide-y divide-ink/[0.05] px-2">
        <div className="flex items-center gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#2E3448] to-ink text-[16px] font-semibold text-white">
              {(me.data?.name ?? "S").slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2">
                <span className="truncate font-semibold tracking-[-0.01em]">{me.data?.name ?? "Supervisor"}</span>
                <span className="rounded-full bg-mist px-2 py-0.5 text-[11px] font-semibold text-muted">You</span>
              </p>
              <p className="truncate text-[13px] text-muted">
                Supervisor · {me.data?.phone || "No phone added"} · {langName(myLang)}
              </p>
            </div>
          </div>
          <EditButton label="Edit your details" onClick={() => setEditingMe(true)} />
        </div>
        {!members.length && (
          <p className="p-5 text-center text-sm text-muted">Loading team…</p>
        )}
        {members.length > 0 && !contacts.length && (
          <p className="p-5 text-center text-sm text-muted">No one matches “{query.trim()}”.</p>
        )}
        {contacts.map((t) => {
          const [statusText, statusCls] = t.job
            ? (STATUS[t.job.status] ?? ["On a job", "bg-pastel text-signal"])
            : ["Free", "bg-done-bg text-done"];
          return (
            <div key={t.id} className="flex items-center gap-1">
            <Link
              href={`/supervisor?c=${t.id}`}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-3 transition hover:bg-mist/70"
            >
              <Avatar id={t.id} name={t.name} size={48} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className="font-semibold tracking-[-0.01em]">
                    {t.name}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      statusCls,
                    )}
                  >
                    {statusText}
                  </span>
                </p>
                <p className="truncate text-[13px] text-muted">
                  {t.job
                    ? `#${t.job.number} · ${t.job.customer ?? t.job.appliance} · ${t.job.area}`
                    : `${t.jobsDone} jobs closed today`}
                </p>
                <p className="truncate text-[12px] text-muted">
                  {location === "all" && `${t.team} · `}
                  {t.phone ? `${t.phone} · ` : ""}
                  {t.toolbox ?? "No toolbox"} · {t.languages.map(langName).join(", ")} ·{" "}
                  {t.jobsLeft} left, {t.jobsDone} done
                </p>
              </div>
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pastel text-signal"
                aria-hidden
              >
                <Icon icon={MessageCircleIcon} size={17} />
              </span>
            </Link>
            <EditButton label={`Edit ${t.name}'s details`} onClick={() => setEditing(t)} />
            </div>
          );
        })}
      </GlassCard>
      {/* Toolboxes: parts, prices and what's left, updated as bills go out. */}
      <h2 className="mb-2 mt-8 flex items-baseline justify-between px-1 text-[13px] font-semibold text-muted">
        Toolboxes
        <Link href="/supervisor/stock" className="text-[13px] font-semibold text-signal">
          See all combined
        </Link>
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {boxes.map((b) => (
          <Link
            key={b.id}
            href={`/supervisor/stock?box=${b.id}`}
            className="text-left transition active:scale-[0.99]"
          >
            <GlassCard className="flex h-full items-center gap-3 p-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-pastel text-signal">
                <Icon icon={WrenchIcon} size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="font-semibold">{b.name}</span>
                  {b.totals.out > 0 && (
                    <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[11px] font-semibold text-danger">
                      {b.totals.out} out
                    </span>
                  )}
                  {b.totals.onHold > 0 && (
                    <span className="rounded-full bg-offline-bg px-2 py-0.5 text-[11px] font-semibold text-offline">
                      {b.totals.onHold} on hold
                    </span>
                  )}
                </span>
                <span className="block truncate text-[13px] text-muted">
                  {[location === "all" ? b.area : null, b.people.map((p) => p.name).join(", ") || "No one on it"].filter(Boolean).join(" · ")}
                </span>
                <span className="block text-[12px] text-muted">
                  {inr(b.totals.valueInr)} of parts · {b.totals.units} units
                  {b.totals.usedToday ? ` · ${inr(b.totals.usedToday)} used today` : ""}
                </span>
              </span>
              <Icon icon={ChevronRightIcon} size={16} className="shrink-0 text-muted" />
            </GlassCard>
          </Link>
        ))}
      </div>
      {talk.confirm}
      <MySheet open={editingMe} onClose={() => setEditingMe(false)} me={me} />
      <AddPerson
        key={editing?.id ?? "new"}
        open={adding || !!editing}
        editing={editing}
        toolboxes={team?.toolboxes ?? []}
        locations={(team?.locations ?? []).map((l) => l.name)}
        defaultLocation={location === "all" ? undefined : location}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onAdded={() => void reloadTeam()}
      />
    </Page>
  );
}

/**
 * Add someone to the team: who they are, the language they hear voice notes in (plus any
 * others they speak), and a toolbox of parts. Laid out like a settings page: each choice is one row that
 * opens its own list, so the whole form fits on a phone without scrolling. Then hand them
 * a link that signs their phone in as them.
 */
function AddPerson({
  open,
  editing,
  toolboxes,
  locations,
  defaultLocation,
  onClose,
  onAdded,
}: {
  open: boolean;
  /** Set to change someone already on the team. */
  editing?: TeamMember | null;
  toolboxes: Toolbox[];
  locations: string[];
  defaultLocation?: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const pin = usePin();
  const [myLang] = useSupervisorLang();
  const [name, setName] = useState(editing?.name ?? "");
  const [phone, setPhone] = useState(editing?.phone ?? "");
  // Main language first: the one FieldNote translates voice notes into for them.
  const [langs, setLangs] = useState<string[]>(editing?.languages.length ? editing.languages : ["te", "en"]);
  const [toolboxId, setToolboxId] = useState<string>(editing?.toolboxId ?? "new");
  const [pick, setPick] = useState<null | "main" | "also" | "toolbox" | "place">(null);
  // Where they work. Empty = the location you're looking at, else the first one.
  const [place, setPlace] = useState(editing?.team ?? "");
  const [newPlace, setNewPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{
    id: string;
    name: string;
    toolbox: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const close = () => {
    setName("");
    setPhone("");
    setLangs(["te", "en"]);
    setToolboxId("new");
    setPlace("");
    setNewPlace("");
    setPick(null);
    setError(null);
    setAdded(null);
    setCopied(false);
    onClose();
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    if (editing) {
      const res = await fetch(`/api/team/${editing.id}`, {
        method: "PATCH",
        headers: pinHeaders(pin),
        body: JSON.stringify({ name: name.trim(), phone: phone.trim(), languages: langs, team, toolboxId }),
      });
      const j = await res.json().catch(() => ({ ok: false }));
      setBusy(false);
      if (!j.ok) {
        haptic("error");
        return setError(j.error ?? "Could not save");
      }
      haptic("success");
      onAdded();
      return close();
    }
    const res = await fetch("/api/team", {
      method: "POST",
      headers: pinHeaders(pin),
      body: JSON.stringify({
        name: name.trim(),
        phone: phone || undefined,
        languages: langs,
        toolboxId: toolboxId === "new" ? undefined : toolboxId,
        team: team || undefined,
      }),
    });
    const j = await res.json();
    setBusy(false);
    if (!j.ok) {
      haptic("error");
      return setError(j.error ?? "Could not add");
    }
    setAdded({ id: j.technician.id, name: j.technician.name, toolbox: j.toolbox.name });
    onAdded();
  };

  const main = langs[0];
  const also = langs.slice(1);
  const team = place || defaultLocation || locations[0] || "";
  // A shared toolbox only makes sense within one location.
  const placeToolboxes = toolboxes.filter((v) => !team || !v.area || v.area === team);
  const toolbox = placeToolboxes.find((v) => v.id === toolboxId);
  const first = name.trim().split(/\s+/)[0] || "They";
  const signInId = added?.id ?? editing?.id;
  const link =
    signInId && typeof window !== "undefined"
      ? `${location.origin}/?tech=${signInId}`
      : "";
  // A toolbox's other people (not the one being edited).
  const others = (v: Toolbox) => v.crew.filter((n) => n !== editing?.name);
  const blue =
    "min-h-13 w-full rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none";

  // ---- A list opened from one of the rows: same sheet, its content swaps ----
  const back = () => setPick(null);
  let list: { title: string; sub: string; body: React.ReactNode } | null = null;
  if (!added && pick) {
    const title =
      pick === "main"
        ? "Hears voice notes in"
        : pick === "also"
          ? "Also speaks"
          : pick === "place"
            ? "Location"
            : "Toolbox";
    const sub =
      pick === "main"
        ? `Whatever language you talk in, ${first === "They" ? "they hear" : `${first} hears`} it in this one.`
        : pick === "also"
          ? "Helps FieldNote understand them when they mix languages."
          : pick === "place"
            ? "Where they take jobs. Each location gets its own chats, space and numbers; you can still see all of them together."
            : "The spare parts they carry. Parts used on a job come off it at billing; if a part isn't in it, you get asked first.";
    list = {
      title,
      sub,
      body: (
        <>
          <div className="-mx-1 flex min-h-0 shrink! flex-col overflow-y-auto px-1">
            {pick === "place" ? (
              <>
                <Group>
                  {locations.map((l) => (
                    <ListRow
                      key={l}
                      title={l}
                      on={team === l}
                      onClick={() => {
                        setPlace(l);
                        setToolboxId("new");
                        back();
                      }}
                    />
                  ))}
                </Group>
                <p className="mt-4 mb-1.5 px-1 text-[12px] font-semibold tracking-wide text-muted uppercase">
                  New location
                </p>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = newPlace.trim().replace(/\s+/g, " ");
                    if (!v) return;
                    setPlace(v);
                    setToolboxId("new");
                    setNewPlace("");
                    back();
                  }}
                >
                  <input
                    className="min-h-12 min-w-0 flex-1 rounded-2xl border border-ink/10 bg-white px-4 text-[15px] outline-none placeholder:text-muted focus:border-signal"
                    value={newPlace}
                    onChange={(e) => setNewPlace(e.target.value)}
                    placeholder="City or area, e.g. Kondapur"
                    aria-label="New location"
                    maxLength={40}
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    disabled={!newPlace.trim()}
                    className="min-h-12 rounded-2xl bg-ink px-4 text-[14px] font-semibold text-white disabled:opacity-30"
                  >
                    Add
                  </button>
                </form>
              </>
            ) : pick === "toolbox" ? (
              <Group>
                <ListRow
                  title={editing ? "A new toolbox of their own" : "Their own new toolbox"}
                  sub="Starts with two of each part"
                  on={toolboxId === "new"}
                  onClick={() => {
                    setToolboxId("new");
                    back();
                  }}
                />
                {placeToolboxes.map((v) => (
                  <ListRow
                    key={v.id}
                    title={v.name}
                    sub={
                      others(v).length
                        ? `Shared with ${others(v).join(", ")}`
                        : v.id === editing?.toolboxId
                          ? "Theirs now"
                          : "No one on it"
                    }
                    on={toolboxId === v.id}
                    onClick={() => {
                      setToolboxId(v.id);
                      back();
                    }}
                  />
                ))}
              </Group>
            ) : (
              <Group>
                {LANGUAGES.filter(
                  (l) => pick === "main" || l.code !== main,
                ).map((l) => {
                  const on =
                    pick === "main" ? l.code === main : also.includes(l.code);
                  return (
                    <ListRow
                      key={l.code}
                      title={l.name}
                      sub={l.code === "en" ? undefined : l.native}
                      on={on}
                      multi={pick === "also"}
                      onClick={() => {
                        if (pick === "main") {
                          setLangs([
                            l.code,
                            ...langs.filter((c) => c !== l.code),
                          ]);
                          back();
                        } else
                          setLangs(
                            on
                              ? langs.filter((c) => c !== l.code)
                              : [...langs, l.code],
                          );
                      }}
                    />
                  );
                })}
              </Group>
            )}
          </div>
          {pick === "also" && (
            <button type="button" onClick={back} className={blue}>
              Done{also.length ? ` · ${also.length} picked` : ""}
            </button>
          )}
        </>
      ),
    };
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      label={list?.title ?? (editing ? `Edit ${editing.name}` : "Add a person")}
      title={
        list ? (
          <ListTitle onBack={back}>{list.title}</ListTitle>
        ) : added ? (
          `${added.name} is on the team`
        ) : editing ? (
          `Edit ${editing.name}`
        ) : (
          "Add a person"
        )
      }
      subtitle={
        list?.sub ??
        (added
          ? `${added.toolbox} · ready for jobs`
          : editing
            ? "Changes show up in chats, jobs and on their phone right away"
            : "They show up in chats, jobs and the space right away")
      }
    >
      {list ? (
        list.body
      ) : added ? (
        <>
          <div className="flex items-center gap-3 rounded-2xl bg-mist/70 p-3">
            <Avatar id={added.id} name={added.name} size={48} />
            <div className="min-w-0">
              <p className="font-semibold">{added.name}</p>
              <p className="text-[13px] text-muted">
                Open this link on {added.name}&apos;s phone to sign in as them.
              </p>
            </div>
          </div>
          <p className="break-all rounded-2xl border border-ink/10 bg-white px-4 py-3 font-mono text-[13px]">
            {link}
          </p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(link);
              setCopied(true);
            }}
            className={blue}
          >
            {copied ? "Copied" : "Copy sign-in link"}
          </button>
          <Link
            href="/supervisor/jobs"
            className="grid min-h-12 place-items-center rounded-full border border-ink/10 bg-white font-semibold"
          >
            Give {added.name} a job
          </Link>
          <button
            type="button"
            onClick={close}
            className="min-h-10 text-[14px] font-semibold text-muted"
          >
            Done
          </button>
        </>
      ) : (
        <>
          {/* Who: their face fills in as you type. */}
          <div className="flex items-center gap-3.5">
            <Avatar
              id={name.trim().toLowerCase() || "new"}
              name={name.trim() || "+"}
              size={56}
              className={cn(!name.trim() && "opacity-40")}
            />
            <Group className="flex-1">
              <input
                className="min-h-12 w-full bg-transparent px-4 text-[16px] font-semibold outline-none placeholder:font-medium placeholder:text-muted"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name"
                aria-label="Name"
                autoComplete="off"
              />
              <input
                className="min-h-12 w-full border-t border-ink/[0.06] bg-transparent px-4 text-[15px] outline-none placeholder:text-muted"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone (optional)"
                aria-label="Phone (optional)"
                inputMode="tel"
                autoComplete="off"
              />
            </Group>
          </div>

          <Group>
            <SettingRow
              label="Hears voice notes in"
              value={langName(main)}
              onClick={() => setPick("main")}
            />
            <SettingRow
              label="Also speaks"
              value={also.length ? also.map(langName).join(", ") : "None"}
              muted={!also.length}
              onClick={() => setPick("also")}
            />
            <SettingRow
              label="Location"
              value={team || "Main"}
              hint={team && !locations.includes(team) ? "new" : undefined}
              onClick={() => setPick("place")}
            />
            <SettingRow
              label="Toolbox"
              value={toolbox ? toolbox.name : "Own, new"}
              hint={toolbox && others(toolbox).length ? `shared` : undefined}
              onClick={() => setPick("toolbox")}
            />
          </Group>
          <p className="-mt-1 px-1 text-[12px] leading-snug text-muted">
            {myLang !== main
              ? `You talk in ${langName(myLang)}, ${first === "They" ? "they hear" : `${first} hears`} it in ${langName(main)}. `
              : ""}
            FieldNote translates every voice note both ways.
          </p>

          {error && (
            <p className="px-1 text-[13px] font-medium text-danger">{error}</p>
          )}
          <button
            type="button"
            disabled={!name.trim() || busy}
            onClick={submit}
            className={cn(blue, "mt-1")}
          >
            {editing
              ? busy
                ? "Saving…"
                : name.trim()
                  ? "Save changes"
                  : "Type their name"
              : busy
                ? "Adding…"
                : name.trim()
                  ? `Add ${name.trim()} to the team`
                  : "Type their name to add them"}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(link);
                haptic("success");
                setCopied(true);
              }}
              className="min-h-10 text-[14px] font-semibold text-signal"
            >
              {copied ? "Sign-in link copied" : `Copy ${editing.name}'s sign-in link`}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}

type Me = { data: { name: string; phone: string } | null; reload: () => Promise<void> | void };

/** The supervisor's own name and number (their language is kept with it). */
function useSupervisorMe(): Me {
  const { data, reload } = usePoll<{ supervisor?: { name: string; phone: string } }>("/api/settings", 30_000);
  return { data: data?.supervisor ?? null, reload };
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition hover:bg-mist hover:text-ink active:scale-95"
    >
      <Icon icon={SquarePenIcon} size={17} />
    </button>
  );
}

/** The supervisor edits their own name, number and language. */
function MySheet({ open, onClose, me }: { open: boolean; onClose: () => void; me: Me }) {
  const pin = usePin();
  const [lang] = useSupervisorLang();
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Unedited fields show what's saved.
  const nameV = name ?? me.data?.name ?? "";
  const phoneV = phone ?? me.data?.phone ?? "";
  const close = () => {
    setName(null);
    setPhone(null);
    setError(null);
    onClose();
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: pinHeaders(pin),
      body: JSON.stringify({ supervisorName: nameV.trim(), supervisorPhone: phoneV.trim() }),
    });
    const j = await res.json().catch(() => ({ ok: false }));
    setBusy(false);
    if (!j.ok) {
      haptic("error");
      return setError(j.error ?? "Could not save");
    }
    haptic("success");
    await me.reload();
    close();
  };
  return (
    <>
      <Sheet open={open && !langOpen} onClose={close} label="Your details" title="Your details" subtitle="Technicians see your name and can call this number">
        <div className="flex items-center gap-3.5">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#2E3448] to-ink text-[20px] font-semibold text-white">
            {(nameV.trim() || "S").slice(0, 1).toUpperCase()}
          </span>
          <Group className="flex-1">
            <input
              className="min-h-12 w-full bg-transparent px-4 text-[16px] font-semibold outline-none placeholder:font-medium placeholder:text-muted"
              value={nameV}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              aria-label="Your name"
              maxLength={40}
              autoComplete="name"
            />
            <input
              className="min-h-12 w-full border-t border-ink/[0.06] bg-transparent px-4 text-[15px] outline-none placeholder:text-muted"
              value={phoneV}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone"
              aria-label="Phone"
              inputMode="tel"
              maxLength={20}
              autoComplete="tel"
            />
          </Group>
        </div>
        <Group>
          <SettingRow label="Your language" value={langName(lang)} onClick={() => setLangOpen(true)} />
        </Group>
        <p className="-mt-1 px-1 text-[12px] leading-snug text-muted">Technicians&apos; voice notes and photos are translated into your language.</p>
        {error && <p className="px-1 text-[13px] font-medium text-danger">{error}</p>}
        <button
          type="button"
          disabled={!nameV.trim() || busy}
          onClick={save}
          className="mt-1 min-h-13 w-full rounded-full bg-gradient-to-b from-[#4A82FF] to-signal py-3.5 font-semibold text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)] transition active:scale-[0.98] disabled:from-[#AFC6FB] disabled:to-[#AFC6FB] disabled:shadow-none"
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </Sheet>
      <LanguageSheet open={open && langOpen} onClose={() => setLangOpen(false)} />
    </>
  );
}

/** Rows grouped in one rounded card, like a settings page. */
function Group({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[20px] border border-ink/[0.08] bg-white [&>*+*]:border-t [&>*+*]:border-ink/[0.06]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function SettingRow({
  label,
  value,
  hint,
  muted,
  onClick,
}: {
  label: string;
  value: string;
  hint?: string;
  muted?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition active:bg-mist"
    >
      <span className="shrink-0 text-[15px] font-medium">{label}</span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-right text-[15px]",
          muted ? "text-muted" : "font-semibold text-signal",
        )}
      >
        {value}
        {hint && <span className="font-medium text-muted"> {hint}</span>}
      </span>
      <Icon
        icon={ChevronRightIcon}
        size={16}
        className="shrink-0 text-ink/30"
      />
    </button>
  );
}

function ListRow({
  title,
  sub,
  on,
  multi,
  onClick,
}: {
  title: string;
  sub?: string;
  on: boolean;
  multi?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={on}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition active:bg-mist"
    >
      <span className="min-w-0 flex-1">
        <span
          className={cn("block text-[15px] font-semibold", on && "text-signal")}
        >
          {title}
        </span>
        {sub && <span className="block text-[13px] text-muted">{sub}</span>}
      </span>
      <RadioDot on={on} />
    </button>
  );
}

function ListTitle({
  children,
  onBack,
}: {
  children: React.ReactNode;
  onBack: () => void;
}) {
  return (
    <span className="-ml-1.5 flex items-center gap-1">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="grid h-9 w-9 place-items-center rounded-full text-ink hover:bg-mist"
      >
        <Icon icon={ArrowLeftIcon} size={18} />
      </button>
      {children}
    </span>
  );
}

/** "just now", "4 min ago", "2 h ago". */
function ago(at: number, now: number) {
  const m = Math.round((now - at) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}
