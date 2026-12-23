import type { Dictionary } from "../../../i18n/dictionary";
import { compareEn } from "./en";
import { type CompareMessages, compareFr } from "./fr";

export type { CompareMessages };

export const compareMessages: Dictionary<CompareMessages> = { fr: compareFr, en: compareEn };
