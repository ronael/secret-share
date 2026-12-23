import { answerMessages } from "../../client/features/answer/messages";
import { askMessages } from "../../client/features/ask/messages";
import { createMessages } from "../../client/features/create/messages";
import { followMessages } from "../../client/features/follow/messages";
import { openMessages } from "../../client/features/open/messages";
import type { Format } from "../../client/i18n/format";
import type { Locale } from "../../client/i18n/locale";
import { terminalEn } from "./en";
import { terminalFr } from "./fr";

/**
 * Tous les textes d'une langue. Le secret déjà ouvert, expiré ou abîmé se dit ici comme sur le
 * site, avec les mêmes phrases : `site` les prend dans les textes de ses écrans.
 */
export function messagesIn(locale: Locale, format: Format) {
  return {
    ...(locale === "fr" ? terminalFr(format) : terminalEn(format)),
    site: {
      create: createMessages[locale](format),
      open: openMessages[locale](format),
      follow: followMessages[locale](format),
      ask: askMessages[locale](format),
      answer: answerMessages[locale](format),
    },
  };
}

export type Messages = ReturnType<typeof messagesIn>;
