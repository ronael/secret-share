import type { Dictionary } from "../../../i18n/dictionary";
import { followEn } from "./en";
import { type FollowMessages, followFr } from "./fr";

export type { FollowEnd } from "./fr";
export type { FollowMessages };

export const followMessages: Dictionary<FollowMessages> = { fr: followFr, en: followEn };
