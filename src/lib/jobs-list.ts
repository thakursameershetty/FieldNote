import type { DataStore } from "./store/types";
import type { Job } from "./types";

/** A camera-help session not tied to a job. */
export const isHelp = (j: Pick<Job, "kind">) => j.kind === "help";

/** Every real job: help sessions are kept as jobs (for the live call and history) but aren't work. */
export async function listJobs(store: DataStore) {
  return (await store.list<Job>("jobs")).filter((j) => !isHelp(j));
}
