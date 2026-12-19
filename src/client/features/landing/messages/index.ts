import type { Dictionary } from "../../../i18n/dictionary";
import { landingEn } from "./en";
import { type LandingMessages, landingFr } from "./fr";

export type { LandingMessages };

export const landingMessages: Dictionary<LandingMessages> = { fr: landingFr, en: landingEn };
