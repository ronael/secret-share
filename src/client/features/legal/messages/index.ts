import type { Dictionary } from "../../../i18n/dictionary";
import { legalEn } from "./en";
import { type LegalMessages, legalFr } from "./fr";

export type { LegalMessages };

export const legalMessages: Dictionary<LegalMessages> = { fr: legalFr, en: legalEn };
