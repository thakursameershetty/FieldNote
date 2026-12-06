"use client";

import { cn } from "@/lib/utils";

/** The words typed, lower-case: a row matches when every word appears somewhere in it. */
export const searchWords = (q: string) => q.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** True when every word is in one of the texts (no words: everything matches). */
export function matchesAll(words: string[], ...texts: (string | number | null | undefined)[]) {
  if (!words.length) return true;
  const hay = texts
    .filter((t) => t !== null && t !== undefined && t !== "")
    .join(" ")
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** One search field for every list in the dashboard. Esc clears it. */
export function SearchBar({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-full border border-ink/[0.06] bg-white/80 px-3.5 text-muted transition focus-within:border-signal/40 focus-within:bg-white focus-within:ring-2 focus-within:ring-signal/20",
        className,
      )}
    >
      <svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        placeholder={placeholder}
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        autoComplete="off"
        spellCheck={false}
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink/10 text-ink/60">
          <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      )}
    </label>
  );
}
