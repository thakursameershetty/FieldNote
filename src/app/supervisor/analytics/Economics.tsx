"use client";

import { useState } from "react";
import { Card } from "@/components/ui";
import { usePoll } from "@/hooks/usePoll";
import type { CostBreakdown } from "@/lib/economics";
import type { EconomicsSettings } from "@/lib/types";
import { inr, inr2 } from "@/lib/util";
import { pinHeaders, usePin } from "../pin";

interface Row {
  jobId: string;
  number: number;
  appliance: string;
  status: string;
  source: string;
  audioInSec: number;
  audioOutSec: number;
  noteAudioSec: number;
  tokensIn: number;
  tokensOut: number;
  tokensEstimated: boolean;
  timeToCloseSec: number | null;
  cost: CostBreakdown;
}
interface Econ {
  rows: Row[];
  averageInr: number;
  reference: CostBreakdown;
  basisInr: number;
  basisMeasured: boolean;
  value: { jobsPerMonth: number; revenuePerJob: number; marginPct: number; costPerTechMonth: number; timeSavedInr: number };
  economics: EconomicsSettings;
}

const EDITABLE: [keyof EconomicsSettings, string][] = [
  ["fxInrPerUsd", "₹ per US$"],
  ["subscriptionInrPerMonth", "Subscription ₹/tech/month"],
  ["jobsPerDay", "Jobs per day"],
  ["liveAudioInUsdPerMin", "Live audio in $/min"],
  ["liveAudioOutUsdPerMin", "Live audio out $/min"],
  ["infraInrPerJob", "Cloud Run + Firestore ₹/job"],
];

const fmtSec = (s: number | null) => (s == null ? "—" : s < 60 ? `${s} s` : `${Math.floor(s / 60)}m ${s % 60}s`);

/** Unit economics per job: measured cost, the margin, and the rates behind them (editable). */
export function Economics() {
  const pin = usePin();
  const { data, reload } = usePoll<Econ>("/api/economics", 5000);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const save = async () => {
    setSaving(true);
    const economics = Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number.isFinite(v)));
    await fetch("/api/settings", { method: "POST", headers: pinHeaders(pin), body: JSON.stringify({ economics }) });
    setEdit({});
    await reload();
    setSaving(false);
  };

  const v = data.value;
  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Unit economics</h2>
        <p className="text-sm text-muted">Measured from each job&apos;s real audio seconds and tokens, priced at paid Gemini rates. The demo itself runs on the free tier.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [data.basisMeasured ? "Average cost per job" : "Cost per job (worked example)", inr2(data.basisInr)],
          ["Revenue per job", inr2(v.revenuePerJob)],
          ["Gross margin", `${v.marginPct}%`],
          ["Technician time saved", `${inr2(v.timeSavedInr)}/job`],
        ].map(([k, val]) => (
          <Card key={k} className="p-4">
            <p className="text-xs text-muted">{k}</p>
            <p className="tabular mt-1 text-2xl font-semibold">{val}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-muted">
            <tr className="border-b border-mist">
              {["Job", "Source", "Audio in", "Audio out", "Tokens in / out", "Time to close", "Cost"].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular">
            {!data.rows.length && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-muted">
                  {/* Pinned to the visible width so it doesn't scroll away on phones. */}
                  <span className="sticky left-4 block max-w-[calc(100vw-5rem)] whitespace-normal">No measured jobs yet. Close a job by voice and it appears here.</span>
                </td>
              </tr>
            )}
            {data.rows.map((r) => (
              <tr key={r.jobId} className="border-b border-mist">
                <td className="px-4 py-3 font-medium">
                  #{r.number} <span className="font-normal text-muted">{r.appliance}</span>
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${r.source === "offline_note" ? "bg-offline-bg text-offline" : "bg-pastel text-signal"}`}>
                    {r.source === "offline_note" ? "offline note" : "live"}
                  </span>
                </td>
                <td className="px-4 py-3">{Math.round(r.audioInSec + r.noteAudioSec)} s</td>
                <td className="px-4 py-3">{Math.round(r.audioOutSec)} s</td>
                <td className="px-4 py-3">
                  {r.tokensIn.toLocaleString()} / {r.tokensOut.toLocaleString()}
                  {r.tokensEstimated && <span className="ml-1 text-xs text-muted">est.</span>}
                </td>
                <td className="px-4 py-3">{fmtSec(r.timeToCloseSec)}</td>
                <td className="px-4 py-3 font-semibold">{inr2(r.cost.totalInr)}</td>
              </tr>
            ))}
          </tbody>
          {!!data.rows.length && (
            <tfoot>
              <tr>
                <td colSpan={6} className="px-4 py-3 text-right text-muted">
                  Average over {data.rows.length} job{data.rows.length > 1 ? "s" : ""}
                </td>
                <td className="tabular px-4 py-3 font-semibold">{inr2(data.averageInr)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Projection · one technician, one month</h2>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-2 text-sm">
            <dt className="text-muted">Jobs</dt>
            <dd className="tabular">{v.jobsPerMonth}</dd>
            <dt className="text-muted">Processing cost</dt>
            <dd className="tabular">{inr(v.costPerTechMonth)}</dd>
            <dt className="text-muted">Subscription</dt>
            <dd className="tabular">{inr(data.economics.subscriptionInrPerMonth)}</dd>
            <dt className="font-medium">Gross margin</dt>
            <dd className="tabular font-semibold text-done">
              {inr(data.economics.subscriptionInrPerMonth - v.costPerTechMonth)} · {v.marginPct}%
            </dd>
          </dl>
          <p className="mt-3 text-xs text-muted">
            Worked example from the PRD (2.5 min in, 0.7 min out, 3,000/500 tokens): {inr2(data.reference.totalInr)} per job.
          </p>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold">Rates and assumptions</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {EDITABLE.map(([k, label]) => (
              <label key={k} className="text-xs text-muted">
                {label}
                <input
                  inputMode="decimal"
                  value={edit[k] ?? String(data.economics[k])}
                  onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
                  className="tabular mt-1 block min-h-11 w-full rounded-xl bg-mist px-3 text-sm text-ink"
                />
              </label>
            ))}
          </div>
          <button
            onClick={save}
            disabled={saving || !Object.keys(edit).length}
            className="mt-4 min-h-12 w-full rounded-2xl bg-signal font-semibold text-white disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save and recompute"}
          </button>
        </Card>
      </div>
    </section>
  );
}
