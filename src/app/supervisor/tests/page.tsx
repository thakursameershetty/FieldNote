"use client";

import { useState } from "react";
import { CheckIcon } from "@/components/icons/check";
import { XIcon } from "@/components/icons/x";
import { Icon } from "@/components/Icon";
import { Card } from "@/components/ui";
import { usePoll } from "@/hooks/usePoll";
import type { FieldTest } from "@/lib/types";
import { pinHeaders, usePin } from "../pin";
import { Page, PageHeader } from "../ui";
import { TickBox } from "@/components/controls";

const PHRASES = [
  "1 · Telugu-English close-out (#2041)",
  "2 · Barge-in discount correction",
  "3 · Hindi-English close-out (#2043)",
  "5 · Unclear on purpose",
];
const LANGS = ["Telugu-English", "Hindi-English"];
const NOISES = ["Quiet room", "Fan + AC outdoor unit", "Street traffic"];

export default function FieldTests() {
  const pin = usePin();
  const { data, reload } = usePoll<{ runs: FieldTest[] }>("/api/field-tests", 5000);
  const [f, setF] = useState({ phrase: PHRASES[0], language: LANGS[0], noise: NOISES[0], bargeInStopped: true, bargeInStopMs: "", fieldsCorrect: true, notes: "" });
  const [saving, setSaving] = useState(false);

  const runs = data?.runs ?? [];
  const correct = runs.filter((r) => r.fieldsCorrect).length;
  const bargeRuns = runs.filter((r) => r.bargeInStopMs != null);
  const under300 = bargeRuns.filter((r) => r.bargeInStopped && (r.bargeInStopMs ?? 9999) < 300).length;
  const pass = runs.length >= 12 && correct >= 10 && under300 === bargeRuns.length;

  const save = async () => {
    setSaving(true);
    await fetch("/api/field-tests", {
      method: "POST",
      headers: pinHeaders(pin),
      body: JSON.stringify({ ...f, bargeInStopMs: f.bargeInStopMs === "" ? undefined : Number(f.bargeInStopMs) }),
    });
    setF({ ...f, bargeInStopMs: "", notes: "" });
    await reload();
    setSaving(false);
  };

  const select = (k: "phrase" | "language" | "noise", opts: string[]) => (
    <select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="mt-1 block min-h-11 w-full rounded-xl bg-mist px-3 text-sm text-ink">
      {opts.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );

  return (
    <Page wide className="gap-6">
      <PageHeader title="Tests" sub="Noisy Telugu and Hindi barge-in runs" />
      <div>
        <p className="text-sm text-muted">
          Protocol: 4 phrases × 2 languages × 3 noise levels, noise played from a second phone about 1 m away. Pass bar: 10 of 12 runs with
          correct parts, quantity and total, and every barge-in stopping playback in under 300 ms (the job screen shows the stop time after each barge-in).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Runs", `${runs.length} / 12`],
          ["Fields correct", `${correct} of ${runs.length}`],
          ["Barge-ins < 300 ms", `${under300} of ${bargeRuns.length}`],
          ["Result", runs.length < 12 ? "In progress" : pass ? "Pass" : "Below bar"],
        ].map(([k, v]) => (
          <Card key={k} className="p-4">
            <p className="text-xs text-muted">{k}</p>
            <p className={`mt-1 text-xl font-semibold ${k === "Result" && runs.length >= 12 ? (pass ? "text-done" : "text-danger") : ""}`}>{v}</p>
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Record a run</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-muted">Phrase{select("phrase", PHRASES)}</label>
          <label className="text-xs text-muted">Language{select("language", LANGS)}</label>
          <label className="text-xs text-muted">Noise{select("noise", NOISES)}</label>
          <label className="text-xs text-muted">
            Barge-in stop (ms)
            <input
              inputMode="numeric"
              value={f.bargeInStopMs}
              onChange={(e) => setF({ ...f, bargeInStopMs: e.target.value.replace(/[^\d.]/g, "") })}
              placeholder="from the job screen"
              className="mt-1 block min-h-11 w-full rounded-xl bg-mist px-3 text-sm text-ink"
            />
          </label>
          <TickBox className="self-end" checked={f.bargeInStopped} onChange={(v) => setF({ ...f, bargeInStopped: v })}>
            Barge-in stopped playback
          </TickBox>
          <TickBox className="self-end" checked={f.fieldsCorrect} onChange={(v) => setF({ ...f, fieldsCorrect: v })}>
            Parts, qty and total right
          </TickBox>
          <label className="text-xs text-muted sm:col-span-3">
            Note
            <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="mt-1 block min-h-11 w-full rounded-xl bg-mist px-3 text-sm text-ink" />
          </label>
        </div>
        <button onClick={save} disabled={saving} className="mt-4 min-h-12 rounded-2xl bg-signal px-6 font-semibold text-white disabled:opacity-50">
          {saving ? "Saving…" : "Add run"}
        </button>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-muted">
            <tr className="border-b border-mist">
              {["#", "Phrase", "Language", "Noise", "Barge-in", "Stop ms", "Fields", "Note"].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!runs.length && (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-muted">
                  No runs yet.
                </td>
              </tr>
            )}
            {runs.map((r, i) => (
              <tr key={r.id} className="border-b border-mist">
                <td className="px-4 py-3 text-muted">{i + 1}</td>
                <td className="px-4 py-3">{r.phrase}</td>
                <td className="px-4 py-3">{r.language}</td>
                <td className="px-4 py-3">{r.noise}</td>
                <td className={`px-4 py-3 ${r.bargeInStopped ? "text-done" : "text-danger"}`}>
                  <Icon icon={r.bargeInStopped ? CheckIcon : XIcon} size={16} label={r.bargeInStopped ? "Stopped" : "Did not stop"} />
                </td>
                <td className="tabular px-4 py-3">{r.bargeInStopMs ?? "—"}</td>
                <td className={`px-4 py-3 ${r.fieldsCorrect ? "text-done" : "text-danger"}`}>
                  <Icon icon={r.fieldsCorrect ? CheckIcon : XIcon} size={16} label={r.fieldsCorrect ? "Correct" : "Wrong"} />
                </td>
                <td className="px-4 py-3 text-muted">{r.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Page>
  );
}
