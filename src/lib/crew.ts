import type { Job } from "./types";

/**
 * Who works a job: the lead (job.technicianId, who owns the bill and closes it out)
 * first, then any helpers. Safe to use on the client.
 */
export const crewOf = (j: Pick<Job, "technicianId" | "crew">) => [j.technicianId, ...(j.crew ?? []).filter((id) => id !== j.technicianId)];

export const onJob = (j: Pick<Job, "technicianId" | "crew">, technicianId: string) => crewOf(j).includes(technicianId);
