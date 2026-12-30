/**
 * Le tableau rempli de données inventées : `pnpm dev:dashboard`, puis http://localhost:8788/example.
 * La fin de l'adresse choisit le scénario : #calme, #alerte, #accroc, #erreurs, #nouveau, #essais,
 * #vide, #partiel, #panne et #attente pour le tableau ; #entree, #creation, #session, #refus et #lien
 * pour sa porte. Cette page n'est jamais construite pour la mise en ligne.
 */
import type { BoardStores } from "../app/App";
import { createBoardStore } from "../app/store";
import { createActivityStore } from "../features/activity/store";
import { createEntranceStore } from "../features/entrance/store";
import { createHealthStore } from "../features/health/store";
import type { SecretEraser } from "../features/report/ports";
import { createReportStore } from "../features/report/store";
import { mountApp } from "../mount";
import { MemoryDevice, MemoryGatekeeper } from "./memory-entrance";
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

const { totals, site, repository, door } = chosen();
const state = door?.state;

const entrance = createEntranceStore(new MemoryGatekeeper(), new MemoryDevice(door?.refusals ?? []), {
  open: state === undefined || typeof state === "object",
  code: state === "creating" ? "exemple" : null,
});

function openBoard(): BoardStores {
  const activity = createActivityStore({ read: totals });
  const health = createHealthStore({ probe: site }, { read: repository });
  return { board: createBoardStore(activity, health), activity, health, report: createReportStore(new MemoryEraser()) };
}

mountApp({ entrance, openBoard, example: true });

if (typeof state === "object") setTimeout(() => entrance.expire(), state.openForMs);
window.addEventListener("hashchange", () => window.location.reload());
