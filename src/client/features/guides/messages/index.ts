import type { Dictionary } from "../../../i18n/dictionary";
import { guidesEn } from "./en";
import { guidesFr, type GuidesMessages } from "./fr";

export type { GuidesMessages };

export const guidesMessages: Dictionary<GuidesMessages> = { fr: guidesFr, en: guidesEn };
