import type { Dictionary } from "../../../i18n/dictionary";
import { answerEn } from "./en";
import { type AnswerMessages, answerFr } from "./fr";

export type { AnswerMessages };

export const answerMessages: Dictionary<AnswerMessages> = { fr: answerFr, en: answerEn };
