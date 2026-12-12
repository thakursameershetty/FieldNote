/**
 * Gemini usage: count every request per model, stop before a limit is hit, and
 * say clearly when FieldNote is out of requests instead of hanging.
 *
 * Limits come from GEMINI_LIMITS, e.g.
 *   GEMINI_LIMITS="gemini-3.5-flash=20/d,5/m; gemini-3.5-flash-lite=1000/d,15/m; gemini-3.8-live=50/d,3/m"
 * A model with no limit set is still counted and shown. Daily counts reset at
 * midnight Pacific time, when Gemini's daily quotas reset. Counts live in memory,
 * like the demo data, so they start again after a deploy.
 */

export type Limit = { day?: number; min?: number };

/** Used when GEMINI_LIMITS doesn't mention a model. Free-tier Flash ran out at about 20 a day. */
const DEFAULT_LIMITS: Record<string, Limit> = {
  "gemini-3.5-flash": { day: 20, min: 5 },
};

/** At this share of a limit the supervisor console turns amber. */
export const WARN_AT = 0.8;

export function parseLimits(raw: string | undefined): Record<string, Limit> {
  const out: Record<string, Limit> = {};
  for (const part of (raw ?? "").split(/[;\n]/)) {
    const [model, spec] = part.split("=").map((s) => s?.trim());
    if (!model || !spec) continue;
    const lim: Limit = {};
    for (const m of spec.matchAll(/(\d+)\s*\/\s*([dm])/gi)) lim[m[2].toLowerCase() === "d" ? "day" : "min"] = Number(m[1]);
    if (lim.day !== undefined || lim.min !== undefined) out[model] = lim;
  }
  return out;
}

export const limitFor = (model: string): Limit => ({ ...DEFAULT_LIMITS[model], ...parseLimits(process.env.GEMINI_LIMITS)[model] });

type Bucket = { day: string; today: number; recent: number[]; pausedUntil: number; pauseReason?: "quota" | "slow" };
const g = globalThis as unknown as { __fnUsage?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = (g.__fnUsage ??= new Map());

const PT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const PT_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const dayKey = (now: number) => PT.format(now);
/** Milliseconds until the next midnight in California. */
export function msToDailyReset(now = Date.now()) {
  const [h, m, s] = PT_TIME.format(now).split(":").map(Number);
  return Math.max(60_000, (24 * 3600 - (h * 3600 + m * 60 + s)) * 1000);
}

function bucket(model: string, now = Date.now()) {
  let b = buckets.get(model);
  if (!b) buckets.set(model, (b = { day: dayKey(now), today: 0, recent: [], pausedUntil: 0 }));
  if (b.day !== dayKey(now)) Object.assign(b, { day: dayKey(now), today: 0, pausedUntil: b.pauseReason === "quota" ? 0 : b.pausedUntil });
  b.recent = b.recent.filter((t) => now - t < 60_000);
  return b;
}

export type Verdict = { ok: true } | { ok: false; retryAfterMs: number; reason: "day" | "minute" | "quota" | "slow" };

/** May we send one more request to this model right now? */
export function check(model: string, now = Date.now()): Verdict {
  const b = bucket(model, now);
  const lim = limitFor(model);
  if (lim.day !== undefined && b.today >= lim.day) return { ok: false, retryAfterMs: msToDailyReset(now), reason: "day" };
  if (lim.min !== undefined && b.recent.length >= lim.min) return { ok: false, retryAfterMs: 60_000 - (now - b.recent[0]), reason: "minute" };
  if (b.pausedUntil > now) return { ok: false, retryAfterMs: b.pausedUntil - now, reason: b.pauseReason ?? "quota" };
  return { ok: true };
}

/** Count one request (sent, whether or not it succeeds: Gemini counts it too). */
export function record(model: string, now = Date.now()) {
  const b = bucket(model, now);
  b.today += 1;
  b.recent.push(now);
}

/** Gemini said no (quota) or was too slow: leave this model alone for a while. */
export function pause(model: string, ms: number, reason: "quota" | "slow", now = Date.now()) {
  const b = bucket(model, now);
  b.pausedUntil = Math.max(b.pausedUntil, now + ms);
  b.pauseReason = reason;
}

export class UsageLimitError extends Error {
  constructor(
    public retryAfterMs: number,
    what?: string,
  ) {
    super(`FieldNote has reached its Gemini usage limit${what ? ` for ${what}` : ""} for now. Try again in ${waitText(retryAfterMs)}.`);
    this.name = "UsageLimitError";
  }
}

export function waitText(ms: number) {
  const min = Math.ceil(ms / 60_000);
  if (min < 2) return "a minute";
  if (min < 90) return `${min} minutes`;
  const h = Math.round(min / 60);
  return `${h} hour${h === 1 ? "" : "s"}`;
}

export type UsageRow = {
  model: string;
  today: number;
  dayLimit?: number;
  lastMinute: number;
  minLimit?: number;
  /** ok: room left · high: at 80% or more of a limit · blocked: no requests until retryAfterMs */
  level: "ok" | "high" | "blocked";
  reason?: "day" | "minute" | "quota" | "slow";
  retryAfterMs?: number;
  resetsInMs: number;
  /** When the daily count starts again (midnight California time), as an ISO time. */
  resetsAt: string;
  /** Requests left today, when there is a daily limit. */
  left?: number;
};

/** Every model that has been used or has a limit, for the supervisor console. */
export function snapshot(models: string[] = [], now = Date.now()): UsageRow[] {
  const names = new Set([...models, ...Object.keys(DEFAULT_LIMITS), ...Object.keys(parseLimits(process.env.GEMINI_LIMITS)), ...buckets.keys()]);
  return [...names].map((model) => {
    const b = bucket(model, now);
    const lim = limitFor(model);
    const v = check(model, now);
    const share = Math.max(lim.day ? b.today / lim.day : 0, lim.min ? b.recent.length / lim.min : 0);
    return {
      model,
      today: b.today,
      dayLimit: lim.day,
      lastMinute: b.recent.length,
      minLimit: lim.min,
      level: !v.ok ? "blocked" : share >= WARN_AT ? "high" : "ok",
      ...(!v.ok && { reason: v.reason, retryAfterMs: v.retryAfterMs }),
      resetsInMs: msToDailyReset(now),
      resetsAt: new Date(now + msToDailyReset(now)).toISOString(),
      ...(lim.day !== undefined && { left: Math.max(0, lim.day - b.today) }),
    };
  });
}

/** Test hook: forget all counts. */
export function resetUsage() {
  buckets.clear();
}
