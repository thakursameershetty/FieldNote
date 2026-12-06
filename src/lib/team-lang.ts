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
