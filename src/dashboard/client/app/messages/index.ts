import type { BoardDictionary } from "../../i18n/dictionary";
import { appEn } from "./en";
import { appFr, type AppMessages } from "./fr";

export const appMessages: BoardDictionary<AppMessages> = { fr: appFr, en: appEn };
