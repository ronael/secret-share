import type { Readable } from "../../../client/core/store";
import { derive } from "../core/derive";
import type { Source } from "../core/source";
import type { ActivityStore } from "../features/activity/store";
import type { HealthStore } from "../features/health/store";
import { type BoardCheck, orderChecks, type Verdict, verdictOf } from "./verdict";

export interface BoardState {
  readonly verdict: Verdict;
  readonly checks: readonly BoardCheck[];
  /** De quand datent les chiffres ; null tant qu'aucun n'est arrivé. */
  readonly updatedAt: number | null;
  /** La dernière demande a échoué : ce qui est affiché date d'avant. */
  readonly stale: boolean;
}

export interface BoardStore extends Readable<BoardState> {
  /** Redemande tout ; vrai si tout a répondu. */
  refresh(): Promise<boolean>;
  /** Redemande ce qui a assez vieilli. */
  refreshDue(): void;
}

export function createBoardStore(activity: ActivityStore, health: HealthStore): BoardStore {
  const sources: readonly Source<unknown>[] = [activity.history, health.site, health.repository];
  const problems = () => sources.map(({ state }) => state.get().problem).filter((problem) => problem !== null);
  /** D'où vient ce que dit chaque point. */
  const origins = { site: health.site, integrity: health.repository, tests: health.repository, budget: activity.history, usage: activity.history };

  /** Une bonne nouvelle trop vieille n'en est plus une ; un problème connu le reste jusqu'à preuve du contraire. */
  function dated(check: BoardCheck): BoardCheck {
    if (check.state === "problem" || !origins[check.name].state.get().outdated) return check;
    return { name: check.name, state: "unknown" };
  }

  function compute(): BoardState {
    const checks = [...health.get().checks, ...activity.get().checks].map(dated);
    const { answer } = activity.get();
    return {
      verdict: verdictOf(
        checks,
        problems().some(({ name }) => name === "session"),
      ),
      checks: orderChecks(checks),
      updatedAt: answer.at,
      stale: answer.at !== null && answer.problem !== null,
    };
  }

  return {
    ...derive([activity, health], compute),
    async refresh() {
      await Promise.all(sources.map((source) => source.refresh()));
      return problems().length === 0;
    },
    refreshDue() {
      for (const source of sources) if (source.isDue()) void source.refresh();
    },
  };
}
