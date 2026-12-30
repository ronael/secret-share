import type { Dictionary } from "../../../i18n/dictionary";
import { openEn } from "./en";
import { type OpenMessages, openFr } from "./fr";

export type { EndCopy, EndPhase, Source } from "./fr";
export type { OpenMessages };

export const openMessages: Dictionary<OpenMessages> = { fr: openFr, en: openEn };
