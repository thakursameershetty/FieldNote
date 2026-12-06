import { VARIANTS, type LangVariant } from "./languages";

/** Languages the conversation can be shown in (every form of every language). The original text is always kept. */
export const TARGETS: Record<string, LangVariant> = VARIANTS;

export type TranslateTarget = string;
