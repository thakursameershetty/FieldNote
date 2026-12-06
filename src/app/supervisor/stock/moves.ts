import type { ToolboxMove } from "@/lib/toolbox";

/** Today: the time. Earlier: the date. */
export const clock = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export const moveText = (m: ToolboxMove, combined: boolean) =>
  [
    m.reason === "restock" ? (m.note ?? "New stock") : m.reason === "move" ? `${m.delta < 0 ? "To" : "From"} ${m.other ?? "another toolbox"}` : `#${m.jobNumber ?? "?"}${m.customer ? ` · ${m.customer}` : ""}`,
    combined ? m.box : null,
  ]
    .filter(Boolean)
    .join(" · ");

