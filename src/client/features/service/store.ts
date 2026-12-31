/**
 * Le voyant du service : ce que le serveur vient de dire de lui-même, et rien de plus. Il n'est vert que sur
 * une réponse, jamais à l'arrivée, ni quand elle ne vient pas, ni quand la dernière date trop.
 */
import { nextUtcDay } from "../../../shared/day";
import { isServiceState, type ServiceState } from "../../../shared/protocol";
import { type ServiceProblem, serviceProblem } from "../../core/service-problem";
import { createStore, type Readable } from "../../core/store";
import { CHECK_PATIENCE_MS } from "../../core/watch";
import type { ServiceDesk } from "./ports";

/** « silent » : on n'en sait rien encore ; « checking » : la réponse se fait attendre. */
export type ServiceStatus = "silent" | "checking" | ServiceState | ServiceProblem;

export interface ServiceStore extends Readable<ServiceStatus> {
  /** Le voyant est à l'écran : repose la question, si ce qu'on sait ne suffit plus. */
  look(): Promise<void>;
  /** Une création vient d'échouer sur cette page : ce qu'on savait ne vaut plus rien, on redemande. */
  doubt(): Promise<void>;
}

/** Ce que le serveur dit de sa journée ressert ce temps-là : chaque question entame les requêtes du jour, que tout le service partage. */
const SAID_MS = 5 * 60_000;
/** Une panne ne ressert qu'un instant, le temps qu'un second voyant pose la même question : la reprise se dit vite. */
const PROBLEM_MS = 3000;
/** Plus vieille, une réponse ne se montre plus : on retrouve un onglet oublié, et on ne sait plus rien. */
const STALE_MS = 10 * 60_000;

/** Vert, rouge ou gris : tout passe, quelque chose ne passe pas, ou on ne sait pas. */
export type Tone = "good" | "bad" | "unknown";

export function toneOf(status: ServiceStatus): Tone {
  switch (status) {
    case "ready":
      return "good";
    case "limited":
    case "full":
    case "server":
    case "quota":
      return "bad";
    // Rien n'est revenu, ou seule cette connexion est refusée : le service marche peut-être très bien.
    case "network":
    case "blocked":
    case "throttled":
    case "silent":
    case "checking":
      return "unknown";
  }
}

export function createServiceStore(desk: ServiceDesk): ServiceStore {
  const status = createStore<ServiceStatus>("silent");
  let answeredAt = Number.NEGATIVE_INFINITY;
  let asking: Promise<void> | null = null;

  async function ask(): Promise<void> {
    if (Date.now() - answeredAt > STALE_MS) status.set("silent");
    const patience = setTimeout(() => {
      if (status.get() === "silent") status.set("checking");
    }, CHECK_PATIENCE_MS);
    const next = await desk.state().catch(serviceProblem);
    clearTimeout(patience);
    answeredAt = Date.now();
    asking = null;
    status.set(next);
  }

  /** Jusqu'à quand ressert ce qu'on sait. À minuit UTC, les compteurs repartent de zéro : ce qui était plein ne l'est plus. */
  function goodUntil(): number {
    return isServiceState(status.get()) ? Math.min(answeredAt + SAID_MS, nextUtcDay(answeredAt)) : answeredAt + PROBLEM_MS;
  }

  function look(): Promise<void> {
    if (asking === null && Date.now() >= goodUntil()) asking = ask();
    return asking ?? Promise.resolve();
  }

  return {
    get: status.get,
    subscribe: status.subscribe,
    look,
    doubt() {
      answeredAt = Number.NEGATIVE_INFINITY;
      return look();
    },
  };
}
