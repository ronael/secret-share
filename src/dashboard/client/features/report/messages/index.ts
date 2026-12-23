import type { BoardDictionary } from "../../../i18n/dictionary";
import { reportEn } from "./en";
import { reportFr, type ReportMessages } from "./fr";

export const reportMessages: BoardDictionary<ReportMessages> = { fr: reportFr, en: reportEn };
