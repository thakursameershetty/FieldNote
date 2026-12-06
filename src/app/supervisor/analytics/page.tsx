"use client";

import { AreaLine, ChartCard, Legend, SegmentedBar, SERIES, StackedBars, StackedColumns } from "@/components/charts";
import { usePoll } from "@/hooks/usePoll";
import type { CostBreakdown } from "@/lib/economics";
import { inr, inr2 } from "@/lib/util";
import { locationLabel, useLocations } from "../location";
import { pinHeaders, usePin } from "../pin";
import { Page, PageHeader } from "../ui";
import { Economics } from "./Economics";

interface Data {
  techs: { id: string; name: string }[];
  days: { date: string; sample: boolean; jobs: Record<string, number>; billedInr: number }[];
  byType: { type: string; label: string; approved: number; rejected: number; pending: number }[];
  approvalWaitMin: number | null;
  pendingNow: number;
  todayByTech: { id: string; name: string; done: number; active: number; notStarted: number; billedInr: number }[];
  cost: CostBreakdown;
  costMeasured: number;
  value: { jobsPerMonth: number; revenuePerJob: number; marginPct: number; costPerTechMonth: number; timeSavedInr: number };
}

const dayLabel = (iso: string, last: boolean) => (last ? "Today" : new Date(`${iso}T00:00`).toLocaleDateString("en-IN", { day: "numeric" }));
const dayTitle = (iso: string, last: boolean) =>
  `${new Date(`${iso}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}${last ? " · today, live" : " · sample"}`;

/**
 * How the team is doing: jobs closed, money billed, what gets escalated, and what the AI
 * costs per job. Today is live; the days before it are sample history for the demo.
 */
export default function Analytics() {
  const pin = usePin();
  const { location } = useLocations();
  const { data } = usePoll<Data>(`/api/analytics?team=${encodeURIComponent(location)}`, 5000, { headers: pinHeaders(pin) });

  if (!data)
    return (
      <Page wide>
        <PageHeader title="Analytics" sub="Loading…" />
      </Page>
    );

  const n = data.days.length;
  // One colour per person in a fixed order; a ninth person onwards folds into "Other".
  const named = data.techs.length > SERIES.length ? data.techs.slice(0, SERIES.length - 1) : data.techs;
  const folded = data.techs.slice(named.length).map((t) => t.id);
  const series = [
    ...named.map((t, i) => ({ key: t.id, label: t.name, color: SERIES[i] })),
    ...(folded.length ? [{ key: "other", label: `Other (${folded.length})`, color: SERIES[SERIES.length - 1] }] : []),
  ];
  const days = data.days.map((d) => ({ ...d, jobs: { ...d.jobs, other: folded.reduce((s, id) => s + (d.jobs[id] ?? 0), 0) } as Record<string, number> }));
  const jobsTotal = data.days.reduce((s, d) => s + Object.values(d.jobs).reduce((a, b) => a + b, 0), 0);
  const billedTotal = data.days.reduce((s, d) => s + d.billedInr, 0);
  const requests = data.byType.reduce((s, t) => s + t.approved + t.rejected, 0);
  const rejected = data.byType.reduce((s, t) => s + t.rejected, 0);
  const today = data.todayByTech;

  const costParts = [
    { label: "Listening (audio in)", value: data.cost.audioInInr, color: SERIES[0] },
    { label: "Speaking (audio out)", value: data.cost.audioOutInr, color: SERIES[1] },
    { label: "Text, notes, cloud, WhatsApp", value: data.cost.tokensInr + data.cost.noteInr + data.cost.infraInr + data.cost.messagingInr, color: SERIES[2] },
  ];

  return (
    <Page wide>
      <PageHeader title="Analytics" sub={`Last 14 days · ${locationLabel(location)} · earlier days are sample data, today is live`} />

      {/* Headline: one hero number, then the tiles. */}
      <div className="mt-6 grid gap-3 md:grid-cols-[1.3fr_1fr_1fr] lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="glass-strong rounded-[24px] p-5 md:row-span-2 lg:row-span-1">
          <p className="text-[13px] text-muted">Billed, last 14 days</p>
          <p className="mt-1 text-[48px] font-semibold leading-none tracking-[-0.05em]">{inr(billedTotal)}</p>
          <p className="mt-2 text-[13px] text-muted">
            {jobsTotal} jobs closed · {inr(Math.round(billedTotal / Math.max(1, jobsTotal)))} a job
          </p>
        </div>
        {[
          ["Requests decided", `${requests}`, `${Math.round((rejected / Math.max(1, requests)) * 100)}% rejected · ${data.pendingNow} waiting now`],
          ["Approval wait", data.approvalWaitMin == null ? "—" : `${data.approvalWaitMin < 1 ? "<1" : Math.round(data.approvalWaitMin)} min`, data.approvalWaitMin == null ? "No decisions yet today" : "Average today, request to decision"],
          ["AI cost per job", inr2(data.cost.totalInr), data.costMeasured ? `Measured over ${data.costMeasured} job${data.costMeasured > 1 ? "s" : ""}` : "Worked example (no jobs measured yet)"],
        ].map(([k, v, s]) => (
          <div key={k} className="glass rounded-[24px] p-5">
            <p className="text-[13px] text-muted">{k}</p>
            <p className="mt-1 text-[28px] font-semibold leading-none tracking-[-0.04em]">{v}</p>
            <p className="mt-2 text-[12px] leading-snug text-muted">{s}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <ChartCard
          title="Jobs closed per day"
          sub="By technician. Hover a day for the split."
          legend={<Legend items={series} />}
          table={{
            columns: ["Day", ...series.map((s) => s.label), "Total"],
            rows: days.map((d, i) => [dayTitle(d.date, i === n - 1), ...series.map((s) => d.jobs[s.key] ?? 0), series.reduce((a, s) => a + (d.jobs[s.key] ?? 0), 0)]),
          }}
        >
          <StackedColumns
            rows={days.map((d, i) => ({ key: d.date, label: dayLabel(d.date, i === n - 1), title: dayTitle(d.date, i === n - 1), values: d.jobs }))}
            series={series}
          />
        </ChartCard>

        <ChartCard
          title="Today, by technician"
          sub="Live. Where each person's jobs stand right now."
          legend={
            <Legend
              items={[
                { label: "Done", color: SERIES[0] },
                { label: "On it", color: SERIES[1] },
                { label: "Not started", color: SERIES[2] },
              ]}
            />
          }
          table={{
            columns: ["Technician", "Done", "On it", "Not started", "Billed"],
            rows: today.map((t) => [t.name, t.done, t.active, t.notStarted, inr(t.billedInr)]),
          }}
        >
          <StackedBars
            rows={today.map((t) => ({ key: t.id, label: t.name, values: { done: t.done, active: t.active, notStarted: t.notStarted } }))}
            series={[
              { key: "done", label: "Done", color: SERIES[0] },
              { key: "active", label: "On it", color: SERIES[1] },
              { key: "notStarted", label: "Not started", color: SERIES[2] },
            ]}
          />
          <p className="mt-3 text-[12px] text-muted">
            Billed today: {today.map((t) => `${t.name} ${inr(t.billedInr)}`).join(" · ")}
          </p>
        </ChartCard>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Billed per day"
          sub="Total of bills sent to customers."
          table={{ columns: ["Day", "Billed"], rows: data.days.map((d, i) => [dayTitle(d.date, i === n - 1), inr(d.billedInr)]) }}
        >
          <AreaLine
            points={data.days.map((d, i) => ({ key: d.date, label: dayLabel(d.date, i === n - 1), title: dayTitle(d.date, i === n - 1), value: d.billedInr }))}
            label="Billed"
            format={inr}
          />
        </ChartCard>

        <ChartCard
          title="What needs the supervisor"
          sub="Requests by reason, last 14 days. Discounts are the most common and the most often refused."
          legend={
            <Legend
              items={[
                { label: "Approved", color: SERIES[0] },
                { label: "Rejected", color: SERIES[1] },
              ]}
            />
          }
          table={{ columns: ["Reason", "Approved", "Rejected", "Waiting"], rows: data.byType.map((t) => [t.label, t.approved, t.rejected, t.pending]) }}
        >
          <StackedBars
            rows={[...data.byType].sort((a, b) => b.approved + b.rejected - (a.approved + a.rejected)).map((t) => ({ key: t.type, label: t.label, values: { approved: t.approved, rejected: t.rejected } }))}
            series={[
              { key: "approved", label: "Approved", color: SERIES[0] },
              { key: "rejected", label: "Rejected", color: SERIES[1] },
            ]}
          />
        </ChartCard>
      </div>

      <ChartCard
        className="mt-4"
        title={`Where ${inr2(data.cost.totalInr)} of AI goes, per job`}
        sub={`Gemini Live listening and talking, plus everything else. A technician's month of jobs costs ${inr(data.value.costPerTechMonth)}; the margin on the subscription is ${data.value.marginPct}%.`}
        legend={<Legend items={costParts.map((p) => ({ label: `${p.label} · ${inr2(p.value)}`, color: p.color }))} />}
        table={{ columns: ["Part", "Per job"], rows: [...costParts.map((p) => [p.label, inr2(p.value)]), ["Total", inr2(data.cost.totalInr)]] }}
      >
        <SegmentedBar parts={costParts} format={inr2} />
      </ChartCard>

      <div className="mt-10">
        <Economics />
      </div>
    </Page>
  );
}
