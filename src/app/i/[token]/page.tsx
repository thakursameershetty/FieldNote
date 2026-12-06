import { notFound } from "next/navigation";
import { loadSettings } from "@/lib/closeout";
import { getStore } from "@/lib/store";
import type { Invoice } from "@/lib/types";
import { inr } from "@/lib/util";
import { InvoiceActions } from "./PrintButton";

export const metadata = { title: "Invoice · FieldNote", robots: { index: false } };

export default async function InvoicePage({ params }: PageProps<"/i/[token]">) {
  const { token } = await params;
  const store = await getStore();
  const [inv] = await store.list<Invoice>("invoices", { publicToken: token });
  if (!inv) notFound();
  const { business } = await loadSettings(store);
  const date = new Date(inv.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-paper px-6 py-8 print:min-h-0 print:max-w-none print:px-0 print:py-0">
      <div className="mb-6">
        <InvoiceActions jobNumber={inv.jobNumber} totalText={inr(inv.totalInr)} />
      </div>
      <header className="flex items-start justify-between gap-4 border-b border-mist pb-5">
        <div>
          <p className="text-xl font-semibold text-signal">{business.name}</p>
          <p className="text-sm text-muted">{business.city}</p>
        </div>
        <div className="text-right text-sm">
          <p className="font-semibold">Invoice</p>
          <p className="text-muted">Job #{inv.jobNumber}</p>
          <p className="text-muted">{date}</p>
        </div>
      </header>

      <section className="py-5 text-sm">
        <p className="text-muted">Billed to</p>
        <p className="font-medium">{inv.customerName}</p>
        <p className="text-muted">
          {inv.area} · {inv.appliance}
        </p>
      </section>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-mist text-left text-muted">
            <th className="py-2 font-medium">Item</th>
            <th className="py-2 text-right font-medium">Qty</th>
            <th className="py-2 text-right font-medium">Rate</th>
            <th className="py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {inv.lineItems.map((li, i) => (
            <tr key={i} className="border-b border-mist">
              <td className="py-2.5">{li.label}</td>
              <td className="py-2.5 text-right">{li.qty}</td>
              <td className="py-2.5 text-right">{inr(li.unitPriceInr)}</td>
              <td className="py-2.5 text-right">{li.totalInr === 0 && li.unitPriceInr > 0 ? "Warranty" : inr(li.totalInr)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="tabular">
          <tr>
            <td colSpan={3} className="pt-3 text-right text-muted">Subtotal</td>
            <td className="pt-3 text-right">{inr(inv.subtotalInr)}</td>
          </tr>
          {inv.discountInr > 0 && (
            <tr>
              <td colSpan={3} className="pt-1 text-right text-muted">Discount ({inv.discountPct}%{inv.discountApprovalId ? ", approved" : ""})</td>
              <td className="pt-1 text-right">−{inr(inv.discountInr)}</td>
            </tr>
          )}
          <tr>
            <td colSpan={3} className="pt-3 text-right font-semibold">Total (incl. GST)</td>
            <td className="pt-3 text-right text-lg font-semibold">{inr(inv.totalInr)}</td>
          </tr>
        </tfoot>
      </table>

      <section className="mt-6 rounded-2xl bg-mist p-4 text-sm">
        <p className="font-medium">Work summary</p>
        <p className="mt-1">{inv.summaryEn}</p>
        {inv.localLang !== "en" && <p className="mt-1 text-muted">{inv.summaryLocal}</p>}
      </section>

      <footer className="mt-6 flex items-center justify-between text-xs text-muted">
        <span>Prepared by voice with FieldNote · demo invoice, not a tax document</span>
      </footer>
    </main>
  );
}
