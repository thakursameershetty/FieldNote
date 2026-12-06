/**
 * The one play triangle used across the app. Drawn already centred in its box
 * (a hair right of the geometric centre, which is what looks centred for a
 * triangle), so callers never nudge it with translate.
 */
export function PlayGlyph({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className={className} style={{ display: "block" }}>
      <path d="M7 5.6v12.8a1.2 1.2 0 0 0 1.8 1.04l10.4-6.4a1.2 1.2 0 0 0 0-2.08L8.8 4.56A1.2 1.2 0 0 0 7 5.6Z" fill="currentColor" />
    </svg>
  );
}
