import type { Dictionary } from "../../../i18n/dictionary";
import { createEn } from "./en";
import { type CreateMessages, createFr } from "./fr";

export type { CreateMessages };

export const createMessages: Dictionary<CreateMessages> = { fr: createFr, en: createEn };
