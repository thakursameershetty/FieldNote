import { ToolError } from "./closeout";
import { getStore } from "./store";
import type { CatalogueItem, Invoice, Job, LineItem, Technician, Toolbox } from "./types";
import { newId, nowIso } from "./util";

export interface AddOnItem {
  /** A catalogue part (taken from the technician's toolbox). */
  sku?: string;
  /** Anything else: "AC outdoor stand", "Extra visit". */
  label?: string;
  qty: number;
  /** Price per unit; catalogue parts default to the list price. */
  priceInr?: number;
}

/**
 * After a job is billed, more work can still happen ("fit the stand too"). This makes the
 * next bill: the last bill's lines plus the new ones, the same discount in rupees, a fresh
 * link. The old bill stays in the history, marked as replaced. Parts come out of the toolbox.
 */
export async function addToBill(jobId: string, items: AddOnItem[], by: string) {
  const clean = items.filter((i) => i.qty > 0 && (i.sku || i.label?.trim()));
  if (!clean.length) throw new ToolError("Nothing to add", "Pick a part or type what was done, with a price.");
  const store = await getStore();
  return store.transaction(async (tx) => {
    const job = await tx.get<Job>("jobs", jobId);
    if (!job) throw new ToolError("Job not found");
    if (!job.invoiceId) throw new ToolError("This job has no bill yet", "Close the job first, then add to its bill.");
    const prev = await tx.get<Invoice>("invoices", job.invoiceId);
    if (!prev) throw new ToolError("The last bill is missing");
    const tech = await tx.get<Technician>("technicians", job.technicianId);
    const toolbox = tech ? await tx.get<Toolbox>("toolboxes", tech.toolboxId) : null;
    const parts = await Promise.all(clean.map((i) => (i.sku ? tx.get<CatalogueItem>("catalogue", i.sku) : Promise.resolve(null))));

    const at = nowIso();
    const lines: LineItem[] = clean.map((i, k) => {
      const c = parts[k];
      if (i.sku && !c) throw new ToolError(`Unknown part ${i.sku}`);
      const unit = Math.max(0, Math.round(i.priceInr ?? c?.unitPriceInr ?? 0));
      return { label: c?.name ?? i.label!.trim(), ...(c ? { sku: c.sku } : {}), qty: i.qty, unitPriceInr: unit, totalInr: unit * i.qty };
    });
    const lineItems = [...prev.lineItems, ...lines];
    const subtotalInr = lineItems.reduce((s, l) => s + l.totalInr, 0);
    const discountInr = Math.min(prev.discountInr, subtotalInr);
    const version = (prev.version ?? 1) + 1;
    const invoice: Invoice = {
      ...prev,
      id: newId("inv"),
      publicToken: crypto.randomUUID().replace(/-/g, ""),
      lineItems,
      subtotalInr,
      discountInr,
      totalInr: subtotalInr - discountInr,
      status: "sent",
      sentAt: at,
      createdAt: at,
      version,
      previousInvoiceId: prev.id,
      supersededBy: undefined,
      added: lines.map((l) => (l.qty > 1 ? `${l.qty} × ${l.label}` : l.label)),
    };
    delete invoice.supersededBy;

    // Parts used come out of the technician's toolbox.
    const stock = toolbox ? { ...toolbox.stock } : null;
    const ledger = toolbox && stock
      ? lines
          .filter((l) => l.sku)
          .map((l) => {
            const have = stock[l.sku!] ?? 0;
            const take = Math.min(have, l.qty);
            stock[l.sku!] = have - take;
            return { id: newId("sl"), toolboxId: toolbox.id, sku: l.sku!, delta: -take, jobId: job.id, reason: "job", idempotencyKey: `addon-${invoice.id}`, at };
          })
          .filter((l) => l.delta !== 0)
      : [];

    tx.set("invoices", invoice.id, invoice as never);
    tx.update("invoices", prev.id, { supersededBy: invoice.id });
    tx.update("jobs", job.id, {
      invoiceId: invoice.id,
      partsUsed: [...(job.partsUsed ?? []), ...lines.filter((l) => l.sku).map((l) => ({ sku: l.sku!, qty: l.qty, unitPriceInr: l.unitPriceInr }))],
    });
    if (toolbox && stock && ledger.length) {
      tx.update("toolboxes", toolbox.id, { stock, updatedAt: at });
      ledger.forEach((l) => tx.set("stockLedger", l.id, l));
    }
    tx.set("events", newId("ev"), { jobId: job.id, action: "add_to_bill", payload: { by, invoiceId: invoice.id, version, added: invoice.added, totalInr: invoice.totalInr }, at });
    return { ok: true, invoice_id: invoice.id, invoice_url: `/i/${invoice.publicToken}`, version, total_inr: invoice.totalInr, added: invoice.added };
  });
}

/** Every bill a job has had, oldest first. */
export async function billHistory(jobId: string) {
  const store = await getStore();
  const all = await store.list<Invoice>("invoices");
  return all
    .filter((i) => i.jobId === jobId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((i, k) => ({
      id: i.id,
      version: i.version ?? k + 1,
      token: i.publicToken,
      totalInr: i.totalInr,
      added: i.added ?? [],
      replaced: Boolean(i.supersededBy),
      at: i.createdAt,
    }));
}
