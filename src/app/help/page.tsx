import type { Metadata } from "next";
import { HelpTour } from "./HelpTour";

export const metadata: Metadata = {
  title: "How FieldNote works",
  description: "A step-by-step guide to FieldNote: talking a job closed, bills, camera help, offline notes, languages and the supervisor console.",
};

export default function HelpPage() {
  return <HelpTour />;
}
