import { redirect } from "next/navigation";

/** Economics now lives in Analytics. */
export default function Economics() {
  redirect("/supervisor/analytics");
}
