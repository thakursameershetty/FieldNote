import { ArrowRightLeft } from "lucide-react";
import { Fragment } from "react";

/** Text with each "⇄" drawn as an inline icon, so it sits on the line in the page's own weight. */
export function Arrows({ text }: { text: string }) {
  return (
    <>
      {text.split("⇄").map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              <ArrowRightLeft aria-hidden strokeWidth={2.4} className="mx-[0.1em] inline-block h-[1.05em] w-[1.05em] align-[-0.17em]" />
              <span className="sr-only">and</span>
            </>
          )}
          {part}
        </Fragment>
      ))}
    </>
  );
}
