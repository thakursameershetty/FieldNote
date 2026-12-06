import { langName } from "./team-lang";
import { jobView } from "./queries";
import { isHelp } from "./jobs-list";

/** Words the speech recogniser should expect on this job. */
export async function jobVocabulary(jobId: string) {
  const v = await jobView(jobId);
  if (!v) return [];
  const words = [
    ...v.catalogue.filter((c) => isHelp(v.job) || c.applianceTypes.includes(v.job.appliance.type)).flatMap((c) => [c.short, ...c.aliases]),
    v.technician?.name,
    v.customer?.name,
    v.job.area,
    v.job.appliance.brand,
    "FieldNote",
    "warranty",
    "discount",
    "service",
    "filter cleaning",
    "compressor",
  ];
  return [...new Set(words.filter((w): w is string => !!w && w.length > 1))];
}

/** Facts the voice agent needs about this job, built server-side when the token is minted. */
export async function jobContextText(jobId: string) {
  const v = await jobView(jobId);
  if (!v) return null;
  const j = v.job;
  if (isHelp(j)) return helpContextText(v);
  const stock = v.catalogue
    .filter((c) => c.applianceTypes.includes(j.appliance.type))
    .map((c) => `${c.short} ${v.toolbox?.stock[c.sku] ?? 0}`)
    .join(", ");
  return [
    `JOB CONTEXT: Technician ${v.technician?.name} (main language ${langName(v.technician?.languages[0])}${(v.technician?.languages.length ?? 0) > 1 ? `; also ${v.technician!.languages.slice(1).map(langName).join(", ")}` : ""}), ${v.technician?.team} team.`,
    `Job #${j.number}: ${j.appliance.label}${j.appliance.brand ? ` ${j.appliance.brand}` : ""}${j.appliance.model ? ` ${j.appliance.model}` : ""}, ${j.area}.`,
    `Customer ${v.customer?.name}${v.customer?.isRepeat ? " (repeat customer)" : ""}. Complaint: ${j.complaint ?? "not given"}.`,
    `Our parts list for this appliance (name, units in ${v.toolbox?.name}): ${stock}. Anything else said is either service work (no part) or needs one question.`,
    `Discounts above ${v.guardrails.maxDiscountPctWithoutApproval}% and bills above ₹${v.guardrails.maxTotalInrWithoutApproval} need supervisor approval.`,
    v.supervisor.name !== "Supervisor" ? `The supervisor is ${v.supervisor.name}: you may call them by name.` : "",
    j.draft && !["ready_to_close", "closed"].includes(j.status)
      ? `There is already a draft ${j.draft.draftId}: ${j.draft.readback}${j.draft.approvalStatus ? ` (approval ${j.draft.approvalStatus})` : ""}.`
      : "",
    // An earlier call on this job: the agent must continue it, not start over.
    (() => {
      const said = (j.transcript ?? [])
        .filter((l) => l.role !== "system" || l.text.includes(" (voice): ") || l.text.includes(" (photos): ") || l.text.includes(" (asked): "))
        .filter((l) => /[\p{L}\p{N}]/u.test(l.text))
        .slice(-14)
        .map((l) => `${l.role === "technician" ? "Technician" : l.role === "agent" ? "You" : "Walkie"}: ${l.text.slice(0, 220)}`);
      return said.length ? `CONVERSATION SO FAR (earlier on this job, oldest first): ${said.join(" | ")}` : "";
    })(),
    j.draft && j.draft.approvalStatus === "pending"
      ? "The request is still with the supervisor; no decision yet."
      : "",
    j.findings?.length
      ? `TASK TRACK (logged earlier on camera, already known; don't ask again): ${j.findings
          .slice(-12)
          .map((f) => `${f.kind}: ${f.text}${f.partName ? ` [${f.partName}]` : ""}`)
          .join("; ")}.`
      : "",
    j.notes?.length
      ? `Notes from walkie-talkie messages (already agreed; use them, don't ask again): ${j.notes
          .slice(-6)
          .map((n) => `${n.byName}: ${n.text}`)
          .join("; ")}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Camera help that isn't about one of their jobs: any appliance, anywhere (a call from a
 * colleague, a job not in the app, learning). No customer and no bill.
 */
function helpContextText(v: NonNullable<Awaited<ReturnType<typeof jobView>>>) {
  const j = v.job;
  const said = (j.transcript ?? [])
    .filter((l) => l.role !== "system" || l.text.includes(" (voice): ") || l.text.includes(" (asked): "))
    .filter((l) => /[\p{L}\p{N}]/u.test(l.text))
    .slice(-14)
    .map((l) => `${l.role === "technician" ? "Technician" : l.role === "agent" ? "You" : "Walkie"}: ${l.text.slice(0, 220)}`);
  return [
    `GENERAL HELP SESSION, NOT A JOB: Technician ${v.technician?.name} (main language ${langName(v.technician?.languages[0])}), ${v.technician?.team} team, wants help on camera with something that is not one of their assigned jobs.`,
    "Find out what appliance and problem it is from what you see and hear (ask once if unclear), then guide them step by step: safety first (power off, capacitor discharge, gas), what to check, what you see.",
    "There is no customer and no bill here: never call propose_close_out, commit_close_out, request_approval or send_invoice. If they want to bill this work, tell them to ask the supervisor to add it as a job.",
    "log_finding and ask_supervisor work as usual.",
    v.supervisor.name !== "Supervisor" ? `The supervisor is ${v.supervisor.name}.` : "",
    said.length ? `CONVERSATION SO FAR (earlier in this help session, oldest first): ${said.join(" | ")}` : "",
    j.findings?.length ? `ALREADY SEEN ON CAMERA: ${j.findings.slice(-12).map((f) => `${f.kind}: ${f.text}`).join("; ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
