/** Le rythme des requêtes du jour : à cette allure, y en aura-t-il assez jusqu'à minuit UTC ? */
import { projectConfig } from "../project/config/index";
import { DAY_MS } from "./day";

/** La plus longue pause à conseiller à qui attend une réponse, en secondes ; null s'il y en a pour tout le monde. `calls` : les requêtes de la journée. */
export function waitingPause(calls: number, now: number): number | null {
  const { perDay, pauses, shortestDay } = projectConfig.limits.calls;
  const elapsed = Math.max((now % DAY_MS) / DAY_MS, shortestDay);
  return pauses.findLast(({ from }) => calls / perDay / elapsed >= from)?.seconds ?? null;
}
