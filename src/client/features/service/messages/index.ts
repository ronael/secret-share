import type { Dictionary } from "../../../i18n/dictionary";
import { serviceEn } from "./en";
import { type ServiceMessages, serviceFr } from "./fr";

export type { ServiceMessages };

export const serviceMessages: Dictionary<ServiceMessages> = { fr: serviceFr, en: serviceEn };
