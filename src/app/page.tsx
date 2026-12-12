"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { HandIcon } from "@/components/icons/hand";
import { HistoryIcon } from "@/components/icons/history";
import { SquarePenIcon } from "@/components/icons/square-pen";
import { MyDetails } from "@/components/MyDetails";
import { MenuIcon } from "@/components/icons/menu";
import { WrenchIcon } from "@/components/icons/wrench";
import { UsersIcon } from "@/components/icons/users";
import { SparklesIcon } from "@/components/icons/sparkles";
import { WifiOffIcon } from "@/components/icons/wifi-off";
import { applianceIcon } from "@/components/appliance";
import { Icon } from "@/components/Icon";
import { GlassCard, RoundButton, StatusPill, TopBar } from "@/components/glass";
import { StatusChip } from "@/components/ui";
import { Switch } from "@/components/controls";
import { SoundsRow } from "@/components/SoundsSwitch";
import { UsageLeftRow } from "@/components/UsageLeft";
import { RadioDot, Sheet, SheetButton, SheetLabel, SheetLink } from "@/components/Sheet";
import { useTechChosen, useTechId } from "@/hooks/useTechId";
import { LogoMark } from "@/components/Logo";
import { haptic } from "@/lib/haptics";
import { OfflineBanner, QueueSheet, useQueue } from "@/components/Queue";
import { usePoll } from "@/hooks/usePoll";
import { setOfflineMode, useConnectivity } from "@/lib/offline/connectivity";
import type { TodayView } from "@/lib/queries";
import { langName } from "@/lib/team-lang";

function CameraSvg({ size = 26 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

/** "Today 7:40 pm", "Yesterday", "4 Dec". */
function when(at: string) {
  const d = new Date(at);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return days <= 0 ? `Today ${time}` : days === 1 ? `Yesterday ${time}` : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}


export default function Today() {
  const [techId, setTechId] = useTechId();
  const { data, stale, reload } = usePoll<TodayView>(`/api/jobs?tech=${techId}`, 3000, { cacheKey: `today:${techId}` });
  const conn = useConnectivity();
  const { notes } = useQueue();
  const [menu, setMenu] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const router = useRouter();

  const savedOffline = new Set(notes.filter((n) => ["queued", "uploading", "failed"].includes(n.status)).map((n) => n.jobId));
  const draftReady = new Set(notes.filter((n) => n.status === "drafted").map((n) => n.jobId));

  const jobs = data?.jobs ?? [];
  const open = jobs.filter((j) => j.status !== "closed").length;
  // Jobs you can get help on: not billed yet, the one you're on first.
  const helpable = jobs
    .filter((j) => j.status !== "closed" && j.status !== "ready_to_close")
    .sort((a, b) => Number(b.status === "in_progress" || b.status === "awaiting_approval") - Number(a.status === "in_progress" || a.status === "awaiting_approval"));
  const [starting, setStarting] = useState(false);
  // Help that isn't one of their jobs: a help session of its own, kept in their help history.
  const startGeneral = async () => {
    if (!data || starting) return;
    setStarting(true);
    const j = await fetch("/api/help", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ technicianId: data.technician.id }) })
      .then((r) => r.json())
      .catch(() => ({ ok: false }));
    setStarting(false);
    if (j.ok) router.push(`/job/${j.id}?help=1`);
    else haptic("error");
  };
  const getHelp = () => {
    // No jobs open: nothing to pick, straight into help. Otherwise ask: one of the jobs, or something else.
    if (!helpable.length) void startGeneral();
    else setHelpOpen(true);
  };
  const today = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const chosen = useTechChosen();

  // First open on this phone: ask who's using it before showing anyone's jobs.
  if (chosen === null) return <main className="min-h-dvh" />;
  if (!chosen) return <WhoAreYou team={data?.team} onPick={setTechId} />;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10">
      <TopBar
        left={
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            aria-label="My profile"
            className="glass-strong grid h-12 w-12 place-items-center rounded-full text-[17px] font-semibold text-signal transition active:scale-95"
          >
            {(data?.technician.name ?? "Ravi").slice(0, 1)}
          </button>
        }
        center={
          stale ? (
            <StatusPill tone="offline">Saved copy</StatusPill>
          ) : (
            <StatusPill tone={conn.online ? "live" : "offline"}>{conn.online ? "Online" : "No signal"}</StatusPill>
          )
        }
        right={
          <RoundButton label="Menu" onClick={() => setMenu((m) => !m)}>
            <Icon icon={MenuIcon} size={20} play={menu} />
          </RoundButton>
        }
      />

      <div className="mt-8">
        <span className="glass-strong inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-signal">
          <Icon icon={HandIcon} size={14} play={!!data} /> {greeting()}
        </span>
        <h1 className="mt-4 text-[32px] font-semibold leading-[1.08] tracking-[-0.04em]">
          Hi {data?.technician.name ?? "Ravi"}, {data ? (open ? `${open} job${open === 1 ? "" : "s"} to go today.` : "all done for today.") : "loading your day…"}
        </h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] text-muted">
          {data?.toolbox ? (
            <Link
              href="/toolbox"
              className="glass-strong inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-ink transition active:scale-[0.97]"
            >
              <Icon icon={WrenchIcon} size={15} /> {data.toolbox.name}
              <span className="text-muted">›</span>
            </Link>
          ) : (
            <Icon icon={WrenchIcon} size={15} />
          )}
          {[data?.technician.team, today].filter(Boolean).join(" · ")}
        </p>
      </div>

      <div className="mt-6">
        <OfflineBanner onOpen={() => setQueueOpen(true)} />
      </div>

      {/* Stuck on a repair: show FieldNote on camera, it talks you through it and fills the job in. */}
      {data && (
        <button
          type="button"
          onClick={getHelp}
          disabled={!conn.online || starting}
          className="mt-2 flex items-center gap-4 rounded-[26px] bg-gradient-to-br from-[#1B2440] via-[#1E2F66] to-[#2F5BE0] p-4 text-left text-white shadow-[0_18px_36px_-18px_rgba(51,112,247,0.8)] transition active:scale-[0.99] disabled:opacity-60"
        >
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[20px] bg-white/15">
            <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-semibold tracking-[-0.02em]">Get help on camera</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-white/70">
              {conn.online
                ? starting
                  ? "Opening the camera…"
                  : "On a job or anything else: show FieldNote the problem and it talks you through the fix."
                : "Needs signal. Record a voice note on the job instead."}
            </span>
          </span>
        </button>
      )}

      <section className="mt-2 flex flex-col gap-3">
        {!data && <GlassCard className="p-5 text-sm text-muted">Loading jobs…</GlassCard>}
        {jobs.map((j) => {
          const done = j.status === "ready_to_close" || j.status === "closed";
          return (
            <Link key={j.id} href={done ? `/job/${j.id}/done` : `/job/${j.id}`} className="block transition active:scale-[0.99]">
              <GlassCard className={`flex items-center gap-4 p-4 ${done ? "opacity-80" : ""}`}>
                <div
                  className="grid h-14 w-14 shrink-0 place-items-center rounded-[20px] text-white"
                  style={{
                    background: done
                      ? "radial-gradient(circle at 34% 28%, #A6EBC4 0%, #2DBA6F 50%, #168049 100%)"
                      : "radial-gradient(circle at 34% 28%, #A9C6FF 0%, #3D78FA 50%, #1C49C9 100%)",
                    boxShadow: `inset 0 -6px 14px rgba(0,0,0,.15), inset 0 5px 10px rgba(255,255,255,.35), 0 12px 24px -12px ${done ? "rgba(33,168,97,.7)" : "rgba(51,112,247,.7)"}`,
                  }}
                >
                  <Icon icon={applianceIcon(j.appliance.type)} size={24} play={j.status === "in_progress" || undefined} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[17px] font-semibold tracking-[-0.02em]">{j.appliance.label}</span>
                    <StatusChip status={j.status} />
                  </div>
                  <p className="mt-0.5 text-[13px] font-medium text-muted">
                    Job #{j.number} · {j.area}
                    {j.withNames?.length ? (
                      <span className="font-semibold text-signal">
                        {" "}
                        · {j.role === "helper" ? `Helping ${j.withNames[0]}${j.withNames.length > 1 ? ` + ${j.withNames.length - 1}` : ""}` : `With ${j.withNames.join(" & ")}`}
                      </span>
                    ) : null}
                  </p>
                  <div className="mt-1 truncate text-sm text-muted">
                    {savedOffline.has(j.id) ? (
                      <span className="font-medium text-offline">Saved offline · waiting for signal</span>
                    ) : draftReady.has(j.id) && !done ? (
                      <span className="font-medium text-signal">Offline note synced · tap to confirm</span>
                    ) : (
                      <>
                        {j.customer?.name}
                        {j.customer?.isRepeat ? " · repeat" : ""} · {j.complaint}
                      </>
                    )}
                  </div>
                </div>
              </GlassCard>
            </Link>
          );
        })}
      </section>

      {/* Help sessions that weren't for a job: kept like chats, open one to read it or carry on. */}
      {(data?.help.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 px-1 text-[13px] font-semibold text-muted">Help sessions</h2>
          <GlassCard className="divide-y divide-ink/[0.05] px-2">
            {data!.help.map((h) => (
              <Link key={h.id} href={`/job/${h.id}`} className="flex items-center gap-3 rounded-2xl px-2 py-3 transition active:scale-[0.99]">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-pastel text-signal">
                  <CameraSvg size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{h.title}</span>
                  <span className="block text-[12px] text-muted">
                    {when(h.at)}
                    {h.findings ? ` · ${h.findings} thing${h.findings > 1 ? "s" : ""} noted` : ""}
                  </span>
                </span>
              </Link>
            ))}
          </GlassCard>
        </section>
      )}

      {data?.backend === "memory" && <p className="mt-6 text-center text-xs text-muted">Demo data · resets on server restart</p>}
      <Sheet open={helpOpen} onClose={() => setHelpOpen(false)} title="Help with what?" subtitle="FieldNote opens the camera and talks you through it">
        <SheetButton
          icon={<CameraSvg size={18} />}
          iconClass="bg-ink text-white"
          title={starting ? "Opening…" : "Something else"}
          sub="Not one of my jobs · any appliance"
          onClick={() => {
            setHelpOpen(false);
            void startGeneral();
          }}
        />
        <p className="mt-2 px-1 text-[12px] font-semibold text-muted">My jobs</p>
        {helpable.map((j) => (
          <SheetLink
            key={j.id}
            href={`/job/${j.id}?help=1`}
            icon={<Icon icon={applianceIcon(j.appliance.type)} size={18} />}
            iconClass="bg-pastel text-signal"
            title={`${j.appliance.label} · #${j.number}`}
            sub={`${j.customer?.name ?? "Customer"} · ${j.complaint ?? j.area}`}
          />
        ))}
      </Sheet>
      <Sheet open={menu} onClose={() => setMenu(false)} title={data?.technician.name ?? "Me"} subtitle={[data?.toolbox?.name, data?.technician.team].filter(Boolean).join(" · ") || undefined}>
        <SheetButton
          icon={<Icon icon={SquarePenIcon} size={17} />}
          title="My profile"
          sub={[data?.technician.phone, data?.technician.languages?.[0] && `Hears messages in ${langName(data.technician.languages[0])}`].filter(Boolean).join(" · ") || "Name, phone and language"}
          onClick={() => {
            setMenu(false);
            setDetailsOpen(true);
          }}
        />
        <SheetLabel
          icon={<Icon icon={WifiOffIcon} size={17} />}
          iconClass="bg-offline-bg text-offline"
          title="Offline mode"
          sub="Notes wait on the phone and sync when signal is back"
          trailing={<Switch tone="offline" checked={conn.offlineMode} onChange={setOfflineMode} />}
        />
        <SoundsRow />
        <UsageLeftRow />
        <SheetLink
          href="/toolbox"
          icon={<Icon icon={WrenchIcon} size={17} />}
          iconClass="bg-pastel text-signal"
          title={`My toolbox${data?.toolbox ? ` · ${data.toolbox.name}` : ""}`}
          sub="Parts, prices and what's left"
        />
        <SheetButton
          icon={<Icon icon={HistoryIcon} size={17} />}
          title="Offline queue"
          onClick={() => {
            setMenu(false);
            setQueueOpen(true);
          }}
        />
        <SheetLink
          href="/help"
          icon={<Icon icon={SparklesIcon} size={17} />}
          iconClass="bg-pastel text-signal"
          title="How to use FieldNote"
          sub="A step-by-step guide to every feature"
        />
        <SheetLink href="/supervisor" icon={<Icon icon={UsersIcon} size={17} />} title="Supervisor view" />
        {(data?.team.length ?? 0) > 1 && (
          <>
            <p className="mt-2 px-1 text-[12px] font-semibold text-muted">Who&apos;s using this phone</p>
            {data!.team.map((t) => (
              <SheetButton
                key={t.id}
                role="radio"
                aria-checked={t.id === data!.technician.id}
                selected={t.id === data!.technician.id}
                icon={<span className="text-[14px] font-semibold">{t.name.slice(0, 1)}</span>}
                title={t.name}
                trailing={<RadioDot on={t.id === data!.technician.id} />}
                onClick={() => {
                  setTechId(t.id);
                  setMenu(false);
                }}
              />
            ))}
          </>
        )}
      </Sheet>
      <QueueSheet open={queueOpen} onClose={() => setQueueOpen(false)} />
      <MyDetails
        open={detailsOpen}
        me={data?.technician ?? null}
        team={data?.technician.team}
        toolbox={data?.toolbox?.name}
        supervisor={data?.supervisor} onClose={() => setDetailsOpen(false)} onSaved={() => void reload()} />
    </main>
  );
}

/** First screen on a new phone: pick yourself from the team, or go to the supervisor console. */
function WhoAreYou({ team, onPick }: { team?: TodayView["team"]; onPick: (id: string) => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10 pt-14">
      <p className="inline-flex items-center gap-2 text-[15px] font-semibold text-signal">
        <LogoMark size={22} /> FieldNote
      </p>
      <h1 className="mt-3 text-[34px] font-semibold leading-tight tracking-[-0.045em] text-ink">Who are you?</h1>
      <p className="mt-1 text-[15px] text-muted">Pick your name to see your jobs. You can switch later from the ☰ menu.</p>

      <p className="mt-7 px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Technicians</p>
      <div className="mt-2 flex flex-col gap-2">
        {!team
          ? [0, 1, 2].map((i) => <div key={i} className="glass h-[68px] animate-pulse rounded-[20px]" />)
          : team.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  haptic("tap");
                  onPick(t.id);
                }}
                className="glass-strong flex items-center gap-3 rounded-[20px] px-4 py-3 text-left transition active:scale-[0.98]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-signal/10 text-[17px] font-semibold text-signal">{t.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold text-ink">{t.name}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {[t.team, t.languages?.map((l) => langName(l)).join(", ")].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span aria-hidden className="text-[20px] text-muted">›</span>
              </button>
            ))}
      </div>

      <p className="mt-7 px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Supervisor</p>
      <Link href="/supervisor" className="glass-strong mt-2 flex items-center gap-3 rounded-[20px] px-4 py-3 transition active:scale-[0.98]">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-white">
          <Icon icon={UsersIcon} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold text-ink">Supervisor</span>
          <span className="block text-[13px] text-muted">Console for the whole team · demo PIN 2041</span>
        </span>
        <span aria-hidden className="text-[20px] text-muted">›</span>
      </Link>
    </main>
  );
}
