/** Les points surveillés, mis en mots par la partie du tableau à qui ils appartiennent. */
import { projectConfig } from "../../../project/config/index";
import type { CheckLine } from "../core/check";
import type { ActivityMessages } from "../features/activity/messages/fr";
import type { HealthMessages } from "../features/health/messages/fr";
import type { HealthCheck } from "../features/health/usecases/health-checks";
import type { BoardCheck } from "./verdict";

export interface CheckWords {
  readonly activity: ActivityMessages["check"];
  readonly health: HealthMessages["check"];
}

const SITE = `https://${projectConfig.domain}${projectConfig.paths.open}`;
const CHECK_RUNS = projectConfig.sourceUrl === null ? null : `${projectConfig.sourceUrl}/actions/workflows/${projectConfig.evidence.dailyCheck}`;

/** Où mène un problème : là où il se comprend. */
function placeOf(check: HealthCheck): string | null {
  if (check.state !== "problem") return null;
  if (check.name === "site") return SITE;
  if ("url" in check) return check.url;
  return check.name === "integrity" ? CHECK_RUNS : null;
}

export function checkLine(check: BoardCheck, words: CheckWords): CheckLine {
  const id = check.state === "problem" && "kind" in check ? `${check.name}-${check.kind}` : check.name;
  if (check.name === "budget" || check.name === "usage") {
    // Les deux plafonds peuvent être atteints le même jour.
    const budget = check.name === "budget" && check.state === "problem" ? `-${check.budget}` : "";
    return { id: `${id}${budget}`, state: check.state, ...words.activity(check) };
  }
  const { link: label, ...line } = words.health(check);
  const href = placeOf(check);
  return { id, state: check.state, ...line, link: label === undefined || href === null ? undefined : { label, href } };
}
