import { langByCode, LANGUAGES } from "./languages";
import type { DataStore } from "./store/types";
import type { Technician } from "./types";

export const LANG_CODES = LANGUAGES.map((l) => l.code) as [string, ...string[]];
export const langName = (code?: string) => (code ? (langByCode(code)?.name ?? code) : "");

/** The language a technician hears and reads messages in: the first one they speak. */
export const mainLanguage = (t: Pick<Technician, "languages">) => t.languages[0] ?? "te";

/** The supervisor's own language (what technicians' messages are translated into). */
export async function supervisorLanguage(store: DataStore) {
  const d = await store.get<{ language?: string }>("settings", "supervisor");
  return d?.language && langByCode(d.language) ? d.language : "te";
}

export interface SupervisorProfile {
  name: string;
  phone: string;
  language: string;
}

/** The supervisor's own details, shown on the Team page and to technicians. */
export async function supervisorProfile(store: DataStore): Promise<SupervisorProfile> {
  const d = await store.get<{ language?: string; name?: string; phone?: string }>("settings", "supervisor");
  return { name: d?.name?.trim() || "Supervisor", phone: d?.phone ?? "", language: d?.language && langByCode(d.language) ? d.language : "te" };
}

/** Change some of the supervisor's details, keeping the rest. */
export async function setSupervisorProfile(store: DataStore, patch: Partial<SupervisorProfile>) {
  const cur = (await store.get<Record<string, unknown>>("settings", "supervisor")) ?? {};
  const next = { ...cur, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
  await store.set("settings", "supervisor", next as never);
  return supervisorProfile(store);
}
