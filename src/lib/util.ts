export const nowIso = () => new Date().toISOString();

export function newId(prefix = "") {
  const r = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  return prefix ? `${prefix}-${r}` : r;
}

export function inr(n: number) {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export function inr2(n: number) {
  return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** One structured log line; Cloud Logging parses JSON written to stdout. */
export function logLine(event: string, data: Record<string, unknown>) {
  console.log(JSON.stringify({ severity: "INFO", event, ...data, at: nowIso() }));
}
