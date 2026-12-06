/** The FieldNote mark: a voice waveform (the same lines as the live screen's title). */
export function LogoMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      className={className}
    >
      <path d="M2 10v3" />
      <path d="M6 6v11" />
      <path d="M10 3v18" />
      <path d="M14 8v7" />
      <path d="M18 5v13" />
      <path d="M22 10v3" />
    </svg>
  );
}

/** Mark and name together. */
export function Logo({ sub, className }: { sub?: string; className?: string }) {
  return (
    <span className={className ?? "inline-flex items-center gap-2"}>
      <LogoMark size={22} className="shrink-0 text-signal" />
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-[-0.01em]">FieldNote</span>
        {sub && <span className="block text-[12px] font-normal text-muted">{sub}</span>}
      </span>
    </span>
  );
}
