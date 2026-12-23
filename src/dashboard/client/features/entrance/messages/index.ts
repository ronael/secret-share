import type { BoardDictionary } from "../../../i18n/dictionary";
import { entranceEn } from "./en";
import { entranceFr, type EntranceMessages } from "./fr";

export const entranceMessages: BoardDictionary<EntranceMessages> = { fr: entranceFr, en: entranceEn };
