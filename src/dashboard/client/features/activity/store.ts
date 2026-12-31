import type { CountedDay, DayTotals } from "../../../../shared/daily-totals";
import { waitingPause } from "../../../../shared/pace";
import { createStore, type Readable } from "../../../../client/core/store";
import { missingState } from "../../core/check";
import { derive } from "../../core/derive";
import { type Answer, createSource, type Source } from "../../core/source";
import type { Measure, PeriodLength } from "./choices";
import type { TotalsReader } from "./ports";
import { type ActivityCheck, activityChecks } from "./usecases/activity-checks";
import { createHistory, NOTHING, readDays } from "./usecases/history";
import { type Period, periodOf } from "./usecases/period";
import { type DayParts, partsOf } from "./usecases/visitors";

export interface Today extends DayParts {
  /** Le jour UTC en cours, d'après le service. */
  readonly day: string;
  /** Tout ce que mesurent les plafonds, secrets de test compris. */
  readonly totals: DayTotals;
  /** Les requêtes montent trop vite : le service conseille des pauses plus longues à qui attend une réponse. */
  readonly slowed: boolean;
  /** Null : le service ne comptait pas encore hier. */
  readonly yesterday: DayParts | null;
}

export interface ActivityState {
  /** Sur combien de jours, et quelle grandeur au graphique. */
  readonly length: PeriodLength;
  readonly measure: Measure;
  readonly answer: Answer;
  /** Null tant qu'aucun chiffre n'est arrivé. */
  readonly figures: { readonly today: Today; readonly period: Period } | null;
  readonly checks: readonly ActivityCheck[];
}

export interface ActivityStore extends Readable<ActivityState> {
  readonly history: Source<readonly CountedDay[]>;
  show(view: Partial<Pick<ActivityState, "length" | "measure">>): void;
}

const EVERY_MS = 60_000;

export function createActivityStore(totals: TotalsReader): ActivityStore {
  const history = createSource({ load: createHistory(totals), everyMs: EVERY_MS });
  const view = createStore<Pick<ActivityState, "length" | "measure">>({ length: 7, measure: "creations" });

  function compute(): ActivityState {
    const { value, ...answer } = history.state.get();
    const { length, measure } = view.get();
    if (value === undefined) {
      const state = missingState(answer);
      return { length, measure, answer, figures: null, checks: [{ name: "failures", state }, { name: "budget", state }, { name: "usage", state }] };
    }
    const days = readDays(value);
    const [last, before] = [days.at(-1), days.at(-2)?.totals ?? null];
    const counted = last?.totals ?? NOTHING;
    const slowed = waitingPause(counted.calls ?? 0, Date.now()) !== null;
    const today: Today = { day: last?.day ?? "", totals: counted, ...partsOf(counted), slowed, yesterday: before === null ? null : partsOf(before) };
    return { length, measure, answer, figures: { today, period: periodOf(days, length) }, checks: activityChecks(days) };
  }

  return {
    ...derive([history.state, view], compute),
    history,
    show: (change) => view.set((current) => ({ ...current, ...change })),
  };
}
