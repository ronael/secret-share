/**
 * Une donnée demandée à distance, et ce qu'on en sait : la dernière valeur reçue, de quand elle
 * date, si on la redemande, et pourquoi la dernière demande a échoué. Un échec ne retire jamais
 * une valeur déjà là : elle date, voilà tout.
 */
import { createStore, type Readable } from "../../../client/core/store";
import { type Problem, problemOf } from "./problem";

/** Où en est la dernière demande. */
export interface Answer {
  /** Quand la dernière valeur est arrivée ; null si elle n'est jamais venue. */
  readonly at: number | null;
  readonly loading: boolean;
  /** Null si la dernière demande a abouti. */
  readonly problem: Problem | null;
  /** Plus rien n'arrive depuis longtemps : la dernière valeur ne dit plus comment vont les choses. */
  readonly outdated: boolean;
}

export interface SourceState<T> extends Answer {
  /** `undefined` : jamais reçue. */
  readonly value: T | undefined;
}

export interface Source<T> {
  readonly state: Readable<SourceState<T>>;
  /** Redemande la valeur. Une demande déjà en cours sert pour les deux. */
  refresh(): Promise<void>;
  /** Assez vieille pour être redemandée sans que personne ne le demande ? */
  isDue(): boolean;
}

export interface SourceOptions<T> {
  /** `known` : la valeur qu'on a déjà, quand il suffit de la compléter. */
  load(known: T | undefined): Promise<T>;
  /** L'âge auquel elle mérite d'être redemandée. */
  everyMs: number;
  /** En deçà, le serveur redirait la même chose : même le bouton ne la redemande pas. */
  restMs?: number;
}

/** Après un échec, on n'attend pas l'âge ordinaire : la panne est peut-être déjà finie. */
const RETRY_MS = 60_000;
/** Combien de fois l'âge ordinaire une valeur reste crédible quand les demandes échouent. */
const TRUSTED_ROUNDS = 5;

export function createSource<T>({ load, everyMs, restMs = 0 }: SourceOptions<T>): Source<T> {
  const state = createStore<SourceState<T>>({ value: undefined, at: null, loading: false, problem: null, outdated: false });
  let askedAt = Number.NEGATIVE_INFINITY;
  let pending: Promise<void> | null = null;

  async function run(): Promise<void> {
    askedAt = Date.now();
    state.set((current) => ({ ...current, loading: true }));
    try {
      const value = await load(state.get().value);
      state.set({ value, at: Date.now(), loading: false, problem: null, outdated: false });
    } catch (error) {
      state.set((current) => {
        const outdated = current.at !== null && Date.now() - current.at > TRUSTED_ROUNDS * everyMs;
        return { ...current, loading: false, problem: problemOf(error), outdated };
      });
    }
    pending = null;
  }

  /** GitHub a dit quand revenir : avant, il refuserait encore. */
  function mustWait(): boolean {
    const { problem } = state.get();
    return problem?.name === "limited" && Date.now() < problem.until;
  }

  return {
    state,
    refresh() {
      const { problem } = state.get();
      const resting = problem === null && Date.now() - askedAt < restMs;
      if (pending === null && !resting && !mustWait()) pending = run();
      return pending ?? Promise.resolve();
    },
    isDue() {
      if (pending !== null || mustWait()) return false;
      const wait = state.get().problem === null ? everyMs : Math.min(everyMs, RETRY_MS);
      return Date.now() - askedAt >= wait;
    },
  };
}
