import { lastUtcDays } from "../../../../shared/day";
import type { Readable } from "../../../../client/core/store";
import { missingState } from "../../core/check";
import { derive } from "../../core/derive";
import { type Answer, createSource, type Source } from "../../core/source";
import type { Deployment, RepositoryReader, RepositoryState, Run, SiteAnswer, SiteProbe } from "./ports";
import { type CheckedDay, checkedDays, contactChecks, type HealthCheck, integrityCheck, siteCheck, testsCheck } from "./usecases/health-checks";

export interface HealthState {
  readonly answer: Answer;
  /** Null tant que le dépôt n'a pas répondu. */
  readonly repository: { readonly days: readonly CheckedDay[]; readonly deployment: Deployment | null; readonly tests: Run | null } | null;
  readonly checks: readonly HealthCheck[];
}

export interface HealthStore extends Readable<HealthState> {
  readonly site: Source<SiteAnswer>;
  readonly repository: Source<RepositoryState>;
}

const MINUTE_MS = 60_000;
/** Les jours que montre la frise des contrôles. */
const STRIP_DAYS = 30;

/** GitHub accepte 60 demandes par heure et par adresse, et chaque lecture du dépôt en fait quatre. */
export function createHealthStore(probe: SiteProbe, reader: RepositoryReader): HealthStore {
  const site = createSource({ load: () => probe.probe(), everyMs: MINUTE_MS });
  const repository = createSource({ load: () => reader.read(), everyMs: 15 * MINUTE_MS, restMs: 5 * MINUTE_MS });

  // La réponse du site arrive chaque minute : l'âge du dernier contrôle est donc toujours relu.
  function compute(): HealthState {
    const now = Date.now();
    const answered = site.state.get();
    const { value, ...answer } = repository.state.get();
    const siteState: HealthCheck =
      answered.value === undefined ? { name: "site", state: missingState(answered) } : siteCheck(answered.value, value?.deployment === null);
    if (value === undefined) {
      const state = missingState(answer);
      return { answer, repository: null, checks: [siteState, { name: "integrity", state }, { name: "tests", state }, ...contactChecks(now)] };
    }
    const { deployment, tests } = value;
    return {
      answer,
      repository: { days: checkedDays(value, lastUtcDays(now, STRIP_DAYS)), deployment, tests },
      checks: [siteState, integrityCheck(value, now), testsCheck(value), ...contactChecks(now)],
    };
  }

  return { ...derive([site.state, repository.state], compute), site, repository };
}
