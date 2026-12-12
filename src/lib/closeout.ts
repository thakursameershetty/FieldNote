import { getStore, type DataStore } from "./store";
import type {
  Approval,
  ApprovalType,
  CatalogueItem,
  CloseOutDraft,
  Customer,
  DraftPart,
  Invoice,
  Job,
  Lang,
  Settings,
  Technician,
  Toolbox,
} from "./types";
import { inr, newId, nowIso } from "./util";
import type { ProposeCloseOutArgs } from "./schemas";
import { summariseApproval } from "./approval-summary";

export class ToolError extends Error {
  constructor(
    message: string,
    public readonly sayNext?: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function loadSettings(store?: DataStore): Promise<Settings> {
  const s = store ?? (await getStore());
  const [economics, guardrails, session, labour, business, approvals] = await Promise.all(
    ["economics", "guardrails", "session", "labour", "business", "approvals"].map((k) => s.get("settings", k)),
  );
  const strip = <T>(d: unknown) => {
    const { id: _id, ...rest } = (d ?? {}) as Record<string, unknown>;
    void _id;
    return rest as T;
  };
  return {
    economics: strip(economics),
    guardrails: strip(guardrails),
    session: strip(session),
    labourDefaults: strip(labour),
    business: strip(business),
    approvals: { ...APPROVAL_DEFAULTS, ...strip<Partial<Settings["approvals"]>>(approvals) },
  };
}

/** Demo auto-approve is on unless the supervisor turns it off (a reset turns it back on). */
export const APPROVAL_DEFAULTS: Settings["approvals"] = { timeoutSec: 300, demoAutoApproveSec: 5 };

// ---------- Part matching ----------

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}\s/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const singular = (s: string) => (s.length > 3 && s.endsWith("s") ? s.slice(0, -1) : s);

export interface UnmatchedPart {
  spoken_name: string;
  qty: number;
  reason: "not_in_catalogue" | "ambiguous";
  options?: { sku: string; name: string }[];
}

export function matchParts(
  parts: { spoken_name: string; qty: number }[],
  catalogue: CatalogueItem[],
  applianceType: string,
) {
  const matched: { item: CatalogueItem; qty: number }[] = [];
  const unmatched: UnmatchedPart[] = [];
  for (const p of parts) {
    const spoken = singular(norm(p.spoken_name));
    const score = (c: CatalogueItem) => {
      const names = [c.sku, c.name, c.short, ...c.aliases].map((a) => singular(norm(a)));
      if (names.includes(spoken)) return 3;
      if (names.some((a) => a.length > 2 && (spoken.includes(a) || a.includes(spoken)))) return 2;
      return 0;
    };
    let hits = catalogue.map((c) => ({ c, s: score(c) })).filter((h) => h.s > 0);
    const best = Math.max(0, ...hits.map((h) => h.s));
    hits = hits.filter((h) => h.s === best);
    // Prefer parts that fit this appliance.
    const fitting = hits.filter((h) => h.c.applianceTypes.includes(applianceType as never));
    if (fitting.length) hits = fitting;
    if (hits.length === 1) {
      const existing = matched.find((m) => m.item.sku === hits[0].c.sku);
      if (existing) existing.qty += p.qty;
      else matched.push({ item: hits[0].c, qty: p.qty });
    } else if (hits.length > 1) {
      unmatched.push({
        spoken_name: p.spoken_name,
        qty: p.qty,
        reason: "ambiguous",
        options: hits.map((h) => ({ sku: h.c.sku, name: h.c.name })),
      });
    } else {
      unmatched.push({ spoken_name: p.spoken_name, qty: p.qty, reason: "not_in_catalogue" });
    }
  }
  return { matched, unmatched };
}

// ---------- Pricing ----------

export function priceDraft(d: Pick<CloseOutDraft, "parts" | "labourInr" | "discountPct" | "warrantyClaim"> & {
  warrantyApproved?: boolean;
}) {
  const partsTotal = d.warrantyApproved ? 0 : d.parts.reduce((s, p) => s + p.lineTotalInr, 0);
  const subtotalInr = partsTotal + d.labourInr;
  const discountInr = Math.round((subtotalInr * (d.discountPct || 0)) / 100);
  return { partsTotal, subtotalInr, discountInr, totalInr: subtotalInr - discountInr };
}

function partsPhrase(parts: DraftPart[]) {
  if (!parts.length) return "Service only";
  return parts.map((p) => `${p.qty} ${p.short}${p.qty > 1 && !p.short.endsWith("s") ? "s" : ""}`).join(", ");
}

function readbackFor(d: CloseOutDraft) {
  let r = partsPhrase(d.parts);
  if (d.discountPct) r += ` · ${d.discountPct}% off`;
  if (d.warrantyClaim) r += " · warranty claim";
  r += ` · Total ${inr(d.totalInr)}`;
  return r;
}

// ---------- Propose ----------

export async function proposeCloseOut(args: ProposeCloseOutArgs, source: "live" | "offline_note" = "live") {
  const store = await getStore();
  const jobId = args.job_id.replace(/^#/, "").trim();
  const job = await store.get<Job>("jobs", jobId);
  if (!job) throw new ToolError(`Job ${args.job_id} not found`, "Say you could not find that job number.");
  if (job.status === "closed" || job.status === "ready_to_close")
    throw new ToolError(`Job #${job.number} is already ${job.status}`, "Tell the technician this job is already closed.");

  if (args.confidence === "low") {
    return {
      ok: false,
      needs_clarification: true,
      say_next: "Ask the technician exactly one short question about the unclear part, quantity or amount. Do not guess.",
    };
  }

  const [catalogue, toolbox, settings, tech] = await Promise.all([
    store.list<CatalogueItem>("catalogue"),
    store
      .get<Technician>("technicians", job.technicianId)
      .then((t) => (t ? store.get<Toolbox>("toolboxes", t.toolboxId) : null)),
    loadSettings(store),
    store.get<Technician>("technicians", job.technicianId),
  ]);
  if (!toolbox || !tech) throw new ToolError("Technician or toolbox missing");

  const { matched, unmatched } = matchParts(args.parts, catalogue, job.appliance.type);
  if (unmatched.length) {
    const amb = unmatched.find((u) => u.reason === "ambiguous");
    const miss = unmatched[0];
    // Count repeats so the agent asks about one unknown part at most twice.
    const count = job.clarify && norm(job.clarify.name) === norm(miss.spoken_name) ? job.clarify.count + 1 : 1;
    await store.update("jobs", job.id, { clarify: { name: miss.spoken_name, count } });
    const fitting = catalogue.filter((c) => c.applianceTypes.includes(job.appliance.type)).map((c) => c.short);
    return {
      ok: false,
      needs_clarification: true,
      unmatched_parts: unmatched,
      parts_for_this_appliance: fitting,
      say_next: amb
        ? `Ask which part they meant for "${amb.spoken_name}": ${amb.options?.map((o) => o.name).join(" or ")}.`
        : count >= 2
          ? `Do not ask about "${miss.spoken_name}" again. If nothing was replaced, call propose_close_out again with parts empty and put "${miss.spoken_name}" in work_done (for example "${miss.spoken_name} cleaned"). Otherwise leave it out and say the supervisor will add it to the bill later.`
          : `"${miss.spoken_name}" is not a part we stock. Ask ONE short question: was it only cleaned or checked (no part), or was a part replaced? Parts for this appliance: ${fitting.join(", ")}. If it was cleaning or service, call propose_close_out with parts empty and put it in work_done.`,
    };
  }
  if (job.clarify) await store.update("jobs", job.id, { clarify: undefined });

  const parts: DraftPart[] = matched.map(({ item, qty }) => ({
    sku: item.sku,
    name: item.name,
    short: item.short,
    qty,
    unitPriceInr: item.unitPriceInr,
    lineTotalInr: item.unitPriceInr * qty,
  }));
  const stockShort = parts
    .filter((p) => (toolbox.stock[p.sku] ?? 0) < p.qty)
    .map((p) => ({ sku: p.sku, short: p.short, asked: p.qty, inToolbox: toolbox.stock[p.sku] ?? 0 }));

  const labourInr = args.labour_charge_inr ?? settings.labourDefaults[job.appliance.type] ?? 400;
  const discountPct = Math.round((args.discount_pct ?? 0) * 10) / 10;
  const warrantyClaim = !!args.warranty_claim;
  const price = priceDraft({ parts, labourInr, discountPct, warrantyClaim });

  const reasons: ApprovalType[] = [];
  if (discountPct > settings.guardrails.maxDiscountPctWithoutApproval) reasons.push("discount");
  if (warrantyClaim) reasons.push("warranty");
  if (price.totalInr > settings.guardrails.maxTotalInrWithoutApproval) reasons.push("over_limit");
  if (stockShort.length) reasons.push("stock_out");

  const draft: CloseOutDraft = {
    draftId: newId("d"),
    fault: args.fault,
    workDone: args.work_done,
    parts,
    timeSpentMin: args.time_spent_min,
    labourInr,
    discountPct,
    discountReasonQuote: args.discount_reason_quote,
    requestedDiscountPct: discountPct || undefined,
    subtotalInr: price.subtotalInr,
    totalInr: price.totalInr,
    warrantyClaim,
    languageMix: args.language_mix as Lang[],
    readback: "",
    needsApproval: reasons.length > 0,
    approvalReasons: reasons,
    stockShort: stockShort.length ? stockShort : undefined,
    source,
    createdAt: nowIso(),
  };
  draft.readback = readbackFor(draft);

  // A new proposal replaces the old draft. If the old one was waiting on the supervisor,
  // withdraw that request so it leaves their queue (the technician changed the work).
  const old = job.draft;
  let withdrew = false;
  if (old?.approvalId) {
    const ap = await store.get<Approval>("approvals", old.approvalId);
    if (ap?.status === "pending") {
      await store.update("approvals", ap.id, { status: "withdrawn", decidedAt: nowIso(), decidedBy: tech.name });
      withdrew = true;
    }
  }

  await store.update("jobs", job.id, {
    status: "in_progress",
    startedAt: job.startedAt ?? nowIso(),
    draft,
  });
  await logEvent(store, job.id, "propose_close_out", { draftId: draft.draftId, totalInr: draft.totalInr, reasons, withdrewApprovalId: withdrew ? old?.approvalId : undefined });

  const reasonText: Record<ApprovalType, string> = {
    discount: `${discountPct}% discount is above the ${settings.guardrails.maxDiscountPctWithoutApproval}% limit`,
    warranty: "warranty claims need supervisor approval",
    over_limit: `bills over ${inr(settings.guardrails.maxTotalInrWithoutApproval)} need approval`,
    stock_out: `toolbox has only ${stockShort.map((s) => `${s.inToolbox} ${s.short}`).join(", ")}`,
    review: "the technician asked for a check",
  };

  return {
    ok: true,
    draft_id: draft.draftId,
    readback: draft.readback,
    total_inr: draft.totalInr,
    parts: parts.map((p) => ({ sku: p.sku, name: p.short, qty: p.qty, line_total_inr: p.lineTotalInr })),
    labour_inr: labourInr,
    needs_approval: draft.needsApproval,
    approval_reason: reasons.map((r) => reasonText[r]).join("; ") || null,
    approval_type: reasons[0] ?? null,
    unmatched_parts: [],
    withdrew_supervisor_request: withdrew,
    say_next: (withdrew ? "First say in a few words that the supervisor request is cancelled. Then: " : "") + (draft.needsApproval
      ? `Read back "${draft.readback}", say it needs supervisor approval because ${reasons.map((r) => reasonText[r]).join(" and ")}, then call request_approval with type "${reasons[0]}" and the technician's own words.`
      : `Read back exactly the parts and total ("${draft.readback}") in the technician's language mix and ask if you should send the bill.`),
  };
}

// ---------- Request approval ----------

export async function requestApproval(jobId: string, args: { draft_id: string; type: ApprovalType; reason_quote: string }) {
  const store = await getStore();
  const job = await store.get<Job>("jobs", jobId);
  if (!job?.draft || job.draft.draftId !== args.draft_id)
    throw new ToolError("That draft is not the latest one for this job", "Call propose_close_out again first.");
  const draft = job.draft;
  if (draft.approvalId && draft.approvalStatus === "pending") {
    return { ok: true, approval_id: draft.approvalId, status: "pending", say_next: "Tell the technician it is already with the supervisor." };
  }
  const [tech, customer] = await Promise.all([
    store.get<Technician>("technicians", job.technicianId),
    store.get<Customer>("customers", job.customerId),
  ]);
  const type = draft.approvalReasons.includes(args.type) ? args.type : (draft.approvalReasons[0] ?? args.type);
  const before = priceDraft({ ...draft, discountPct: 0 }).totalInr;
  const after =
    type === "warranty" ? priceDraft({ ...draft, warrantyApproved: true }).totalInr : draft.totalInr;
  const approval: Approval = {
    id: newId("ap"),
    jobId: job.id,
    jobNumber: job.number,
    draftId: draft.draftId,
    type,
    beforeInr: before,
    afterInr: after,
    reasonQuote: args.reason_quote || draft.discountReasonQuote || "",
    status: "pending",
    technicianName: tech?.name,
    appliance: `${job.appliance.label}${customer?.isRepeat ? " · repeat customer" : ""}`,
    customerNote: draft.readback,
    fault: draft.fault,
    workDone: draft.workDone,
    createdAt: nowIso(),
  };
  await store.set("approvals", approval.id, approval as never);
  await store.update("jobs", job.id, {
    status: "awaiting_approval",
    // A review the technician asked for also holds the bill until the supervisor answers.
    draft: { ...draft, approvalId: approval.id, approvalStatus: "pending", needsApproval: true },
  });
  await logEvent(store, job.id, "request_approval", { approvalId: approval.id, type }, approval.reasonQuote);
  // Brief for the supervisor, in the background: the request must not wait on it.
  void summariseApproval(approval.id);
  return {
    ok: true,
    approval_id: approval.id,
    status: "pending",
    say_next: "Tell the technician in one short sentence that it has gone to the supervisor and you will tell them the decision. Then wait.",
  };
}

// ---------- Supervisor decision ----------

export async function decideApproval(
  approvalId: string,
  decision: "approved" | "rejected",
  by = "Supervisor",
  auto?: Approval["auto"],
) {
  const store = await getStore();
  return store.transaction(async (tx) => {
    const ap = await tx.get<Approval>("approvals", approvalId);
    if (!ap) throw new ToolError("Approval not found");
    if (ap.status !== "pending") return { approval: ap, changed: false };
    const job = await tx.get<Job>("jobs", ap.jobId);
    const decidedAt = nowIso();
    tx.update("approvals", ap.id, { status: decision, decidedBy: by, decidedAt, ...(auto ? { auto } : {}) });

    if (job?.draft && job.draft.draftId === ap.draftId) {
      const d = { ...job.draft };
      const approved = decision === "approved";
      if (ap.type === "discount" && !approved) d.discountPct = 0;
      const warrantyApproved = ap.type === "warranty" && approved;
      const price = priceDraft({ ...d, warrantyApproved });
      d.subtotalInr = price.subtotalInr;
      d.totalInr = price.totalInr;
      if (warrantyApproved) d.parts = d.parts.map((p) => ({ ...p, lineTotalInr: 0 }));
      // Discount/warranty rejections leave a valid bill; over-limit and stock-out rejections block it.
      const blocking = !approved && (ap.type === "over_limit" || ap.type === "stock_out" || ap.type === "review");
      d.needsApproval = blocking;
      d.approvalStatus = decision;
      d.readback = readbackFor(d);
      tx.update("jobs", job.id, { draft: d, status: "in_progress" });
    }
    tx.set("events", newId("ev"), {
      jobId: ap.jobId,
      action: `approval_${decision}`,
      payload: { approvalId: ap.id, type: ap.type, beforeInr: ap.beforeInr, afterInr: ap.afterInr, by, auto },
      transcriptExcerpt: ap.reasonQuote,
      at: decidedAt,
    });
    return { approval: { ...ap, status: decision, decidedBy: by, decidedAt, auto }, changed: true };
  });
}

/** Text the phone sends into the live session when a decision lands. */
export function decisionMessage(ap: Approval, job: Job | null) {
  const d = job?.draft;
  const total = d ? inr(d.totalInr) : inr(ap.afterInr);
  const kind = { discount: "discount", warranty: "warranty claim", over_limit: "bill over the limit", stock_out: "stock-out", review: "bill check" }[ap.type];
  if (ap.auto === "timeout") {
    return `SUPERVISOR DECISION: NO ANSWER on the ${kind} for job #${ap.jobNumber}, so the bill falls back to the normal price: total ${total}. Tell the technician in one short sentence in his language that the supervisor did not answer in time, so the bill is at the normal price, and ask if you should send the bill at ${total} (draft_id "${ap.draftId}").`;
  }
  if (ap.status === "approved" && ap.type === "review") {
    return `SUPERVISOR DECISION: APPROVED the ${kind} for job #${ap.jobNumber}. Total ${total}. Tell the technician in one short sentence in his language that the supervisor said OK, then ask to send the bill (draft_id "${ap.draftId}").`;
  }
  if (ap.status === "approved") {
    return `SUPERVISOR DECISION: APPROVED the ${kind} for job #${ap.jobNumber}. New total ${total}. The technician already asked for the bill, so call commit_close_out with draft_id "${ap.draftId}" and yes_quote "supervisor approved", then send_invoice, and tell him in one short sentence in his language: approved, ${total}, bill sent.`;
  }
  if (ap.type === "discount" || ap.type === "warranty") {
    return `SUPERVISOR DECISION: REJECTED the ${kind} for job #${ap.jobNumber}. Total stays ${total}. Tell the technician in one short sentence in his language and ask if you should send the bill at ${total}.`;
  }
  return `SUPERVISOR DECISION: REJECTED the ${kind} for job #${ap.jobNumber}. Do not commit. Tell the technician to call the supervisor.`;
}

// ---------- Commit ----------

function localLangOf(mix: Lang[]): Lang {
  return mix.find((l) => l !== "en") ?? "en";
}

function summaries(job: Job, d: CloseOutDraft, total: number) {
  const parts = d.parts.length ? ` Parts: ${partsPhrase(d.parts)}.` : "";
  const en = `${job.appliance.label} serviced. ${d.fault}. ${d.workDone}.${parts} Total ${inr(total)}.`;
  const lang = localLangOf(d.languageMix);
  const local =
    lang === "te"
      ? `మీ ${job.appliance.label} పని పూర్తయింది. మొత్తం ${inr(total)}.`
      : lang === "hi"
        ? `आपके ${job.appliance.label} का काम हो गया। कुल ${inr(total)}।`
        : `Your ${job.appliance.label} is fixed. Total ${inr(total)}.`;
  return { en, local, lang };
}

export async function commitCloseOut(jobId: string, args: { draft_id: string; yes_quote: string }) {
  const store = await getStore();
  const opKey = `commit-${args.draft_id}`;
  const result = await store.transaction(async (tx) => {
    // --- reads ---
    const op = await tx.get<{ result: Record<string, unknown> }>("ops", opKey);
    if (op) return { ...op.result, replayed: true };
    const job = await tx.get<Job>("jobs", jobId);
    if (!job) throw new ToolError("Job not found");
    const d = job.draft;
    if (!d || d.draftId !== args.draft_id)
      throw new ToolError(
        "That draft is not the latest one",
        d ? `Use draft_id "${d.draftId}" instead.` : "Call propose_close_out first.",
      );
    if (d.needsApproval)
      throw new ToolError(
        "This draft still needs supervisor approval",
        d.approvalId ? "Tell the technician we are waiting for the supervisor." : "Call request_approval first.",
      );
    const [tech, customer] = await Promise.all([
      tx.get<Technician>("technicians", job.technicianId),
      tx.get<Customer>("customers", job.customerId),
    ]);
    const toolbox = tech ? await tx.get<Toolbox>("toolboxes", tech.toolboxId) : null;
    if (!toolbox || !tech || !customer) throw new ToolError("Toolbox, technician or customer missing");

    // --- compute ---
    const at = nowIso();
    const stock = { ...toolbox.stock };
    const shortfalls: { sku: string; short: string; missing: number }[] = [];
    const ledger = d.parts.map((p) => {
      const have = stock[p.sku] ?? 0;
      const take = Math.min(have, p.qty);
      if (take < p.qty) shortfalls.push({ sku: p.sku, short: p.short, missing: p.qty - take });
      stock[p.sku] = have - take;
      return { id: newId("sl"), toolboxId: toolbox.id, sku: p.sku, delta: -take, jobId: job.id, idempotencyKey: opKey, at };
    });
    const price = priceDraft(d);
    const totalInr = d.totalInr;
    const sums = summaries(job, d, totalInr);
    const invoice: Invoice = {
      id: newId("inv"),
      jobId: job.id,
      jobNumber: job.number,
      publicToken: crypto.randomUUID().replace(/-/g, ""),
      customerName: customer.name,
      area: job.area,
      appliance: `${job.appliance.label}${job.appliance.model ? ", " + job.appliance.model : ""}`,
      lineItems: [
        ...d.parts.map((p) => ({
          label: p.name,
          sku: p.sku,
          qty: p.qty,
          unitPriceInr: p.unitPriceInr,
          totalInr: p.lineTotalInr,
        })),
        { label: "Labour", qty: 1, unitPriceInr: d.labourInr, totalInr: d.labourInr },
      ],
      labourInr: d.labourInr,
      subtotalInr: price.subtotalInr,
      discountPct: d.discountPct,
      discountInr: price.subtotalInr - totalInr,
      discountApprovalId: d.approvalId,
      totalInr,
      status: "draft",
      summaryEn: sums.en,
      summaryLocal: sums.local,
      localLang: sums.lang,
      createdAt: at,
    };
    const stockAfter = Object.fromEntries(d.parts.map((p) => [p.sku, stock[p.sku]]));
    const res = {
      ok: true,
      invoice_id: invoice.id,
      invoice_url: `/i/${invoice.publicToken}`,
      total_inr: totalInr,
      stock_after: stockAfter,
      say_next: "Now call send_invoice with this invoice_id and channel whatsapp.",
    };

    // --- writes ---
    tx.update("jobs", job.id, {
      status: "ready_to_close",
      fault: d.fault,
      workDone: d.workDone,
      timeSpentMin: d.timeSpentMin,
      partsUsed: d.parts.map((p) => ({ sku: p.sku, qty: p.qty, unitPriceInr: p.unitPriceInr })),
      invoiceId: invoice.id,
      source: d.source,
      committedAt: at,
    });
    tx.update("toolboxes", toolbox.id, { stock, updatedAt: at });
    ledger.forEach((l) => tx.set("stockLedger", l.id, l));
    tx.set("invoices", invoice.id, invoice as never);
    tx.set("ops", opKey, { result: res, at });
    tx.set("events", newId("ev"), {
      jobId: job.id,
      action: "commit_close_out",
      payload: { draftId: d.draftId, invoiceId: invoice.id, totalInr, stockAfter },
      transcriptExcerpt: args.yes_quote,
      at,
    });
    if (shortfalls.length) {
      // Conflict rule: two jobs used the last part. Commit anyway, flag it.
      const apId = newId("ap");
      tx.set("approvals", apId, {
        id: apId,
        jobId: job.id,
        jobNumber: job.number,
        draftId: d.draftId,
        type: "stock_out",
        beforeInr: totalInr,
        afterInr: totalInr,
        reasonQuote: `Toolbox short by ${shortfalls.map((s) => `${s.missing} ${s.short}`).join(", ")} at commit`,
        status: "pending",
        afterCommit: true,
        technicianName: tech.name,
        appliance: job.appliance.label,
        createdAt: at,
      });
    }
    return res;
  });
  return result;
}

// ---------- Send invoice ----------

export async function sendInvoice(jobId: string, args: { invoice_id: string; channel: "whatsapp" | "sms" }, baseUrl: string) {
  const store = await getStore();
  let inv = await store.get<Invoice>("invoices", args.invoice_id);
  if (!inv || inv.jobId !== jobId) {
    // The model sometimes passes the draft id; the job knows its invoice once committed.
    const job = await store.get<Job>("jobs", jobId);
    inv = job?.invoiceId ? await store.get<Invoice>("invoices", job.invoiceId) : null;
  }
  if (!inv) throw new ToolError("No invoice yet for this job", "Call commit_close_out first, then send_invoice with the invoice_id it returns.");
  const settings = await loadSettings(store);
  const link = `${baseUrl.replace(/\/$/, "")}/i/${inv.publicToken}`;
  const summary = `Hello ${inv.customerName}, ${settings.business.name} · Job #${inv.jobNumber}\n${inv.summaryEn}\n${inv.summaryLocal}\nInvoice: ${link}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(summary)}`;
  if (inv.status !== "sent") {
    const at = nowIso();
    await store.update("invoices", inv.id, { status: "sent", sentVia: "whatsapp", sentAt: at });
    await store.update("jobs", jobId, { status: "closed", closedAt: at });
    await logEvent(store, jobId, "send_invoice", { invoiceId: inv.id, channel: "whatsapp" });
  }
  return {
    ok: true,
    whatsapp_url: whatsappUrl,
    invoice_url: link,
    summary_text: summary,
    say_next: "Tell the technician in one short sentence that the bill is sent. Then stop.",
  };
}

export async function logEvent(store: DataStore, jobId: string, action: string, payload?: unknown, transcriptExcerpt?: string) {
  const id = newId("ev");
  await store.set("events", id, { jobId, action, payload: payload ?? null, transcriptExcerpt: transcriptExcerpt ?? null, at: nowIso() });
}
