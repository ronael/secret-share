/** Les points surveillés, mis en mots par la partie du tableau à qui ils appartiennent. */
import { projectConfig } from "../../../project/config/index";
import type { CheckLine } from "../core/check";
import type { ActivityMessages } from "../features/activity/messages/fr";
import type { HealthMessages } from "../features/health/messages/fr";
import { CLOUDFLARE, SITE } from "./places";
import { type BoardCheck, type BoardProblem, isProblem } from "./verdict";

export interface CheckWords {
  readonly activity: ActivityMessages["check"];
  readonly health: HealthMessages["check"];
}

const CHECK_RUNS = projectConfig.sourceUrl === null ? null : `${projectConfig.sourceUrl}/actions/workflows/${projectConfig.evidence.dailyCheck}`;

/** Où mène un problème : là où il se comprend. */
function placeOf(check: BoardProblem): string | null {
  if (check.name === "site") return SITE;
  if (check.name === "failures") return CLOUDFLARE;
  if ("url" in check) return check.url;
  return check.name === "integrity" ? CHECK_RUNS : null;
}

/** Un nom par ligne : les deux plafonds peuvent être atteints le même jour, et des erreurs d'hier s'ajouter à celles du jour. */
function idOf(check: BoardCheck): string {
  if (!isProblem(check)) return check.name;
  if (check.name === "failures") return `failures-${check.state}-${check.when}`;
  if (check.name === "budget") return `budget-${check.kind}-${check.budget}`;
  return "kind" in check ? `${check.name}-${check.kind}` : check.name;
}

function wordsOf(check: BoardCheck, words: CheckWords) {
  return check.name === "failures" || check.name === "budget" || check.name === "usage" ? words.activity(check) : words.health(check);
}

export function checkLine(check: BoardCheck, words: CheckWords): CheckLine {
  const { link: label, ...line } = wordsOf(check, words);
  const href = isProblem(check) ? placeOf(check) : null;
  return { id: idOf(check), state: check.state, ...line, link: label === undefined || href === null ? undefined : { label, href } };
}
