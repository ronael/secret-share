/**
 * Le tableau rempli de données inventées : `pnpm dev:dashboard`, puis http://localhost:8788/example.
 * La fin de l'adresse choisit le scénario : #calme, #alerte, #nouveau, #vide, #partiel, #panne,
 * #session, #attente. Cette page n'est jamais construite pour la mise en ligne.
 */
import { createBoardStore } from "../app/store";
import { createActivityStore } from "../features/activity/store";
import { createHealthStore } from "../features/health/store";
import type { SecretEraser } from "../features/report/ports";
import { createReportStore } from "../features/report/store";
import { mountBoard } from "../mount";
import { type Scenario, type ScenarioName, SCENARIOS } from "./scenarios";

/** Comme le service : un secret ne s'efface qu'une fois. */
class MemoryEraser implements SecretEraser {
  private readonly gone = new Set<string>();

  async erase(id: string) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    const erased = !this.gone.has(id);
    this.gone.add(id);
    return { erased, reason: erased ? null : ("attempts" as const) };
  }
}

function chosen(): Scenario {
  const name = window.location.hash.slice(1);
  return Object.hasOwn(SCENARIOS, name) ? SCENARIOS[name as ScenarioName] : SCENARIOS.calme;
}

const { totals, site, repository } = chosen();
const activity = createActivityStore({ read: totals });
const health = createHealthStore({ probe: site }, { read: repository });
mountBoard({ board: createBoardStore(activity, health), activity, health, report: createReportStore(new MemoryEraser()) }, { example: true });

window.addEventListener("hashchange", () => window.location.reload());
