import type { BoardDictionary } from "../../../i18n/dictionary";
import { healthEn } from "./en";
import { healthFr, type HealthMessages } from "./fr";

export const healthMessages: BoardDictionary<HealthMessages> = { fr: healthFr, en: healthEn };
