"use client";

import { useEffect, useState } from "react";

/**
 * Save the invoice as a PDF (the browser's print dialog, "Save as PDF") and share its link.
 * Opened with ?pdf=1 (the "Invoice PDF" button in the supervisor's chat), the dialog opens by itself.
 */
export function InvoiceActions({ jobNumber, totalText }: { jobNumber: number; totalText: string }) {
  const [copied, setCopied] = useState(false);
  const save = () => {
    // The saved file is named after the page title.
    const was = document.title;
    document.title = `Invoice-${jobNumber}`;
    window.print();
    document.title = was;
  };
  useEffect(() => {
    if (new URLSearchParams(location.search).get("pdf") !== "1") return;
    history.replaceState(null, "", location.pathname);
    const t = setTimeout(save, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const share = async () => {
    const url = location.href.split("?")[0];
    const text = `Invoice for job #${jobNumber} · ${totalText}`;
    if (navigator.share) {
      try {
        return await navigator.share({ title: `Invoice · Job #${jobNumber}`, text, url });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };
  return (
    <div className="no-print flex flex-wrap gap-2">
      <button onClick={save} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-white">
        <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M12 12v6M9 15l3 3 3-3" />
        </svg>
        Save as PDF
      </button>
      <button onClick={() => void share()} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-pastel px-4 text-sm font-semibold text-signal">
        <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
        </svg>
        {copied ? "Link copied" : "Share"}
      </button>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(`Invoice for job #${jobNumber} · ${totalText}`)}`}
        onClick={(e) => {
          e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(`Invoice for job #${jobNumber} · ${totalText}: ${location.href.split("?")[0]}`)}`;
        }}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-done-bg px-4 text-sm font-semibold text-done"
      >
        WhatsApp
      </a>
    </div>
  );
}
