"use client";

import { max } from "d3-array";
import { scaleBand, scaleLinear, scalePoint } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Small d3 chart kit for the supervisor's analytics. d3 does the maths (scales, shapes);
 * React draws the SVG. One look everywhere: thin marks with 4px rounded data ends, 2px
 * surface gaps, hairline grid, text in text colours (never the series colour), a tooltip
 * on every mark, and a table view on every card.
 */

/**
 * Categorical slots in fixed order, never cycled. Validated for adjacent marks (stacks, bars)
 * with all eight; past eight, fold the rest into "Other".
 */
export const SERIES = ["#3370F7", "#F47230", "#00B894", "#F2A600", "#EE7FAC", "#008A17", "#6A4CE2", "#EC4647"] as const;
const GRID = "rgba(15,15,23,0.07)";
const AXIS_TEXT = "#6B7286";
const SURFACE = "#FFFFFF";

export type Series = { key: string; label: string; color: string };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** A bar whose data end is rounded and whose baseline end is square. */
function barPath(x: number, y: number, w: number, h: number, r: number, end: "top" | "right" | "none") {
  if (w <= 0 || h <= 0) return "";
  if (end === "none") return `M${x},${y}h${w}v${h}h${-w}Z`;
  if (end === "top") {
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
  }
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}

type TipRow = { color: string; label: string; value: string; key?: "line" | "rect" };
type Tip = { x: number; y: number; title: string; rows: TipRow[]; foot?: string };

/** One tooltip for every series at that point. Values lead, names follow. */
function Tooltip({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null;
  const left = tip.x > width - 190;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 min-w-[150px] rounded-xl border border-ink/[0.06] bg-white px-3 py-2 text-[12px] shadow-[0_12px_32px_-12px_rgba(16,24,40,0.35)]"
      style={{ top: Math.max(0, tip.y - 12), left: left ? undefined : tip.x + 14, right: left ? width - tip.x + 14 : undefined }}
    >
      <p className="mb-1 font-semibold text-muted">{tip.title}</p>
      {tip.rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 leading-5">
          <span aria-hidden className={r.key === "rect" ? "h-2.5 w-2.5 rounded-[3px]" : "h-[2px] w-3 rounded-full"} style={{ background: r.color }} />
          <span className="tabular font-semibold text-ink">{r.value}</span>
          <span className="text-muted">{r.label}</span>
        </p>
      ))}
      {tip.foot && <p className="mt-1 border-t border-ink/[0.06] pt-1 text-muted">{tip.foot}</p>}
    </div>
  );
}

export function Legend({ items, kind = "rect" }: { items: { label: string; color: string }[]; kind?: "rect" | "line" }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={kind === "rect" ? "h-2.5 w-2.5 rounded-[3px]" : "h-[2px] w-3.5 rounded-full"} style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** A chart card: title, a short line on what it shows, legend, and a Chart/Table switch. */
export function ChartCard({
  title,
  sub,
  legend,
  table,
  children,
  className,
}: {
  title: string;
  sub?: React.ReactNode;
  legend?: React.ReactNode;
  table: { columns: string[]; rows: (string | number)[][] };
  children: React.ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cn("glass rounded-[24px] p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
          {sub && <p className="mt-0.5 text-[13px] leading-snug text-muted">{sub}</p>}
        </div>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="min-h-8 shrink-0 rounded-full bg-mist px-3 text-[12px] font-semibold text-muted transition hover:text-ink"
          aria-pressed={asTable}
        >
          {asTable ? "Chart" : "Table"}
        </button>
      </div>
      {legend && !asTable && <div className="mt-3">{legend}</div>}
      <div className="mt-3">
        {asTable ? (
          <div className="max-h-[320px] overflow-auto rounded-xl border border-ink/[0.06]">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-white text-left text-muted">
                <tr>
                  {table.columns.map((c, i) => (
                    <th key={c} className={cn("px-3 py-2 font-medium", i > 0 && "text-right")}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular">
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-ink/[0.05]">
                    {r.map((v, j) => (
                      <td key={j} className={cn("px-3 py-2", j > 0 && "text-right")}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/** Each non-zero series as a span [from, to] of the stack, in series order. */
function stackOf(series: Series[], values: Record<string, number>) {
  const vals = series.map((s) => values[s.key] ?? 0);
  return series
    .map((s, i) => ({ s, v: vals[i], from: vals.slice(0, i).reduce((a, b) => a + b, 0), to: vals.slice(0, i + 1).reduce((a, b) => a + b, 0) }))
    .filter((d) => d.v > 0);
}

/** Text set inside a coloured fill: white on the deep blue, near-black on the lighter hues. */
const inkOn = (c: string) => (["#3370F7", "#008A17", "#6A4CE2", "#EC4647"].includes(c.toUpperCase()) ? "#FFFFFF" : "#0F0F17");

const compact = (n: number) => (n >= 100_000 ? `${Math.round(n / 1000)}K` : n >= 10_000 ? `${(n / 1000).toFixed(0)}K` : n.toLocaleString("en-IN"));

/** Columns stacked by series, one per day. Hover a day for every series' value. */
export function StackedColumns({
  rows,
  series,
  height = 240,
  format = (n: number) => String(n),
  labelLast = true,
}: {
  rows: { key: string; label: string; title: string; values: Record<string, number> }[];
  series: Series[];
  height?: number;
  format?: (n: number) => string;
  labelLast?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { t: 22, r: 4, b: 26, l: 30 };
  const totals = rows.map((r) => series.reduce((s, x) => s + (r.values[x.key] ?? 0), 0));
  const x = scaleBand<string>()
    .domain(rows.map((r) => r.key))
    .range([m.l, Math.max(m.l + 1, w - m.r)])
    .paddingInner(0.3)
    .paddingOuter(0.15);
  const y = scaleLinear()
    .domain([0, max(totals) || 1])
    .nice(4)
    .range([height - m.b, m.t]);
  const bw = Math.min(24, x.bandwidth());
  const every = Math.max(1, Math.ceil(36 / Math.max(1, x.step())));
  const tip: Tip | null =
    hover == null
      ? null
      : {
          x: (x(rows[hover].key) ?? 0) + x.bandwidth() / 2,
          y: y(totals[hover]),
          title: rows[hover].title,
          rows: [...series].reverse().map((s) => ({ color: s.color, label: s.label, value: format(rows[hover].values[s.key] ?? 0), key: "rect" as const })),
          foot: `Total ${format(totals[hover])}`,
        };

  return (
    <div ref={ref} className="relative" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`${series.map((s) => s.label).join(", ")} by day`} onPointerLeave={() => setHover(null)}>
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={AXIS_TEXT} className="tabular">
                {compact(t)}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const cx = (x(r.key) ?? 0) + (x.bandwidth() - bw) / 2;
            const segs = stackOf(series, r.values);
            return (
              <g key={r.key} opacity={hover == null || hover === i ? 1 : 0.45} style={{ transition: "opacity 120ms" }}>
                {segs.map((d, k) => {
                  const y0 = y(d.from);
                  const y1 = y(d.to);
                  const top = k === segs.length - 1;
                  // 2px surface gap above every segment but the top one.
                  const h = y0 - y1 - (top ? 0 : 2);
                  return <path key={d.s.key} d={barPath(cx, top ? y1 : y1 + 2, bw, h, 4, top ? "top" : "none")} fill={d.s.color} />;
                })}
                {(i % every === (rows.length - 1) % every || i === rows.length - 1) && (
                  <text x={cx + bw / 2} y={height - 8} textAnchor="middle" fontSize={11} fill={i === rows.length - 1 ? "#0F0F17" : AXIS_TEXT} fontWeight={i === rows.length - 1 ? 600 : 400}>
                    {r.label}
                  </text>
                )}
                {labelLast && i === rows.length - 1 && totals[i] > 0 && (
                  <text x={cx + bw / 2} y={y(totals[i]) - 7} textAnchor="middle" fontSize={12} fontWeight={600} fill="#0F0F17" className="tabular">
                    {format(totals[i])}
                  </text>
                )}
                {/* Hit area: the whole day, taller and wider than the bar. */}
                <rect
                  x={x(r.key)}
                  y={m.t}
                  width={x.step()}
                  height={height - m.t - m.b}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${r.title}: ${series.map((s) => `${s.label} ${format(r.values[s.key] ?? 0)}`).join(", ")}`}
                  onPointerEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="outline-none"
                />
              </g>
            );
          })}
          <line x1={m.l} x2={w - m.r} y1={y(0)} y2={y(0)} stroke="rgba(15,15,23,0.18)" />
        </svg>
      )}
      <Tooltip tip={tip} width={w} />
    </div>
  );
}

/** One measure over time: 2px line, a 10% wash, a crosshair that finds the day. */
export function AreaLine({
  points,
  color = SERIES[0],
  label,
  height = 200,
  format = (n: number) => String(n),
}: {
  points: { key: string; label: string; title: string; value: number }[];
  color?: string;
  label: string;
  height?: number;
  format?: (n: number) => string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { t: 24, r: 14, b: 26, l: 38 };
  const x = scalePoint<string>()
    .domain(points.map((p) => p.key))
    .range([m.l, Math.max(m.l + 1, w - m.r)]);
  const y = scaleLinear()
    .domain([0, max(points, (p) => p.value) || 1])
    .nice(4)
    .range([height - m.b, m.t]);
  const px = (p: (typeof points)[number]) => x(p.key) ?? 0;
  const ln = line<(typeof points)[number]>().x(px).y((p) => y(p.value)).curve(curveMonotoneX);
  const ar = area<(typeof points)[number]>().x(px).y0(y(0)).y1((p) => y(p.value)).curve(curveMonotoneX);
  const last = points[points.length - 1];
  const every = Math.max(1, Math.ceil(36 / Math.max(1, x.step())));

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px0 = e.clientX - box.left + m.l;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(px(p) - px0) < Math.abs(px(points[best]) - px0)) best = i;
    });
    setHover(best);
  };
  const hp = hover != null ? points[hover] : null;

  return (
    <div ref={ref} className="relative" style={{ height }}>
      {w > 0 && points.length > 0 && (
        <svg width={w} height={height} role="img" aria-label={`${label} by day`}>
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={AXIS_TEXT} className="tabular">
                {compact(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % every === (points.length - 1) % every ? (
              <text key={p.key} x={px(p)} y={height - 8} textAnchor="middle" fontSize={11} fill={i === points.length - 1 ? "#0F0F17" : AXIS_TEXT} fontWeight={i === points.length - 1 ? 600 : 400}>
                {p.label}
              </text>
            ) : null,
          )}
          <path d={ar(points) ?? ""} fill={color} opacity={0.1} />
          <path d={ln(points) ?? ""} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {hp && <line x1={px(hp)} x2={px(hp)} y1={m.t} y2={height - m.b} stroke="rgba(15,15,23,0.25)" />}
          {[hp ?? last].map((p) => (
            <circle key="dot" cx={px(p)} cy={y(p.value)} r={4.5} fill={color} stroke={SURFACE} strokeWidth={2} />
          ))}
          {!hp && (
            <text x={px(last) - 6} y={y(last.value) - 10} textAnchor="end" fontSize={12} fontWeight={600} fill="#0F0F17" className="tabular">
              {format(last.value)}
            </text>
          )}
          <rect
            x={m.l}
            y={m.t}
            width={Math.max(0, w - m.l - m.r)}
            height={height - m.t - m.b}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}
      <Tooltip tip={hp ? { x: px(hp), y: y(hp.value), title: hp.title, rows: [{ color, label, value: format(hp.value) }] } : null} width={w} />
    </div>
  );
}

/** Horizontal bars, stacked by series, one per row. Total at the bar end. */
export function StackedBars({
  rows,
  series,
  format = (n: number) => String(n),
}: {
  rows: { key: string; label: string; values: Record<string, number> }[];
  series: Series[];
  format?: (n: number) => string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const labelW = 92;
  const endW = 34;
  const rowH = 40;
  const bh = 20;
  const height = rows.length * rowH;
  const totals = rows.map((r) => series.reduce((s, x) => s + (r.values[x.key] ?? 0), 0));
  const x = scaleLinear()
    .domain([0, max(totals) || 1])
    .range([labelW, Math.max(labelW + 1, w - endW)]);
  const tip: Tip | null =
    hover == null
      ? null
      : {
          x: x(totals[hover]),
          y: hover * rowH,
          title: rows[hover].label,
          rows: series.map((s) => ({ color: s.color, label: s.label, value: format(rows[hover].values[s.key] ?? 0), key: "rect" as const })),
        };
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={`${series.map((s) => s.label).join(", ")} by row`} onPointerLeave={() => setHover(null)}>
          {rows.map((r, i) => {
            const cy = i * rowH + (rowH - bh) / 2;
            const segs = stackOf(series, r.values);
            return (
              <g key={r.key} opacity={hover == null || hover === i ? 1 : 0.45} style={{ transition: "opacity 120ms" }}>
                <text x={0} y={cy + bh / 2} dy="0.32em" fontSize={13} fill="#0F0F17">
                  {r.label}
                </text>
                <line x1={labelW} x2={labelW} y1={cy - 4} y2={cy + bh + 4} stroke="rgba(15,15,23,0.18)" />
                {segs.map((d, k) => {
                  const x0 = x(d.from);
                  const x1 = x(d.to);
                  const end = k === segs.length - 1;
                  return <path key={d.s.key} d={barPath(x0, cy, x1 - x0 - (end ? 0 : 2), bh, 4, end ? "right" : "none")} fill={d.s.color} />;
                })}
                <text x={x(totals[i]) + 6} y={cy + bh / 2} dy="0.32em" fontSize={12} fontWeight={600} fill="#0F0F17" className="tabular">
                  {format(totals[i])}
                </text>
                <rect
                  x={0}
                  y={i * rowH}
                  width={w}
                  height={rowH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${r.label}: ${series.map((s) => `${s.label} ${format(r.values[s.key] ?? 0)}`).join(", ")}`}
                  onPointerEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="outline-none"
                />
              </g>
            );
          })}
        </svg>
      )}
      <Tooltip tip={tip} width={w} />
    </div>
  );
}

/** One whole split into parts: a tall segmented bar with each share printed where it fits. */
export function SegmentedBar({ parts, format = (n: number) => String(n) }: { parts: { label: string; value: number; color: string }[]; format?: (n: number) => string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  const gaps = (shown.length - 1) * 2;
  const widths = shown.map((p) => ((w - gaps) * p.value) / total);
  const blocks = shown.map((p, i) => ({
    ...p,
    x: widths.slice(0, i).reduce((s, v) => s + v + 2, 0),
    w: widths[i],
    share: Math.round((p.value / total) * 100),
  }));
  const hb = hover != null ? blocks[hover] : null;
  return (
    <div ref={ref} className="relative h-7">
      {w > 0 && (
        <svg width={w} height={28} role="img" aria-label={blocks.map((b) => `${b.label} ${format(b.value)} (${b.share}%)`).join(", ")} onPointerLeave={() => setHover(null)}>
          {blocks.map((b, i) => (
            <g key={b.label} onPointerEnter={() => setHover(i)} opacity={hover == null || hover === i ? 1 : 0.6}>
              <rect x={b.x} y={0} width={Math.max(0, b.w)} height={28} rx={4} fill={b.color} />
              {b.w > 44 && (
                <text x={b.x + 8} y={14} dy="0.32em" fontSize={12} fontWeight={600} fill={inkOn(b.color)} className="tabular">
                  {b.share}%
                </text>
              )}
            </g>
          ))}
        </svg>
      )}
      <Tooltip tip={hb ? { x: hb.x + hb.w / 2, y: 30, title: hb.label, rows: [{ color: hb.color, label: `${hb.share}% of the total`, value: format(hb.value), key: "rect" }] } : null} width={w} />
    </div>
  );
}
