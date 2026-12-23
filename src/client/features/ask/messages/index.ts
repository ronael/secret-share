import type { Dictionary } from "../../../i18n/dictionary";
import { askEn } from "./en";
import { type AskMessages, askFr } from "./fr";

export type { AskMessages };

export const askMessages: Dictionary<AskMessages> = { fr: askFr, en: askEn };
