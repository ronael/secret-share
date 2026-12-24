/** Ce qu'une période a donné, et comment elle se compare à la précédente. */
import { type Activity, type Ending, ENDINGS, failedActions, NO_ACTIVITY, NO_FAILURES } from "../../../../../shared/daily-totals";
import type { Measure, PeriodLength } from "../choices";
import { isTodayUnusual } from "./activity-checks";
import type { Day } from "./history";
import { type Origins, originsOf } from "./origins";
import { type DayParts, partsOf, type TestCount } from "./visitors";

type Read = (activity: Activity) => number;

const READ: Readonly<Record<Measure, Read>> = {
  creations: ({ creations }) => creations,
  opened: ({ endings }) => endings.opened,
  bytes: ({ bytes }) => bytes,
};

export interface PeriodDay {
  readonly day: string;
  /** Ce qu'ont fait les visiteurs. Null : le service ne comptait pas encore. */
  readonly values: Readonly<Record<Measure, number>> | null;
  /** Demandes de secret, qui ne comptent pas parmi les secrets créés ; zéro aussi quand le service ne les comptait pas à part. */
  readonly requests: number;
  /** En plus, les secrets de test. */
  readonly tests: TestCount;
  /** Les nombres des visiteurs contiennent des secrets de test, que le service ne distinguait pas encore. */
  readonly mixed: boolean;
  /** Erreurs du service ; zéro aussi quand il ne les comptait pas. */
  readonly failed: number;
}

export interface MeasuredPeriod {
  /** Null tant qu'aucun jour de la période n'est compté. */
  readonly sum: number | null;
  /** 0,12 pour 12 % de plus ; null s'il n'y a pas de quoi comparer. */
  readonly change: number | null;
}

export interface Period {
  /** Du plus ancien au plus récent : le dernier est en cours. */
  readonly days: readonly PeriodDay[];
  readonly measures: Readonly<Record<Measure, MeasuredPeriod>>;
  /** Aujourd'hui entre dans la comparaison, bien que la journée ne soit pas finie. */
  readonly countsToday: boolean;
  readonly endings: Readonly<Record<Ending, number>>;
  /** Tous les secrets qui se sont terminés pendant la période. */
  readonly ended: number;
  /** Toutes les demandes de secret de la période. */
  readonly requests: number;
  /** Les pays d'où viennent ces secrets et ces demandes ; null tant que le service ne les compte pas. */
  readonly origins: Origins | null;
  /** En plus, tous les secrets de test, depuis qu'ils se distinguent. */
  readonly tests: TestCount;
  /** Le dernier jour où ils se mêlaient aux autres ; null s'il n'y en a aucun dans la période. */
  readonly mixedUntil: string | null;
  /** Les erreurs de la période, et son pire jour ; null s'il n'y en a aucune. */
  readonly failures: { readonly total: number; readonly worst: PeriodDay } | null;
}

const partsOfDay = ({ totals }: Day): DayParts | null => (totals === null ? null : partsOf(totals));

function sum(days: readonly Day[], read: Read, part: keyof DayParts = "visitors"): number {
  return days.reduce((total, day) => total + read(partsOfDay(day)?.[part] ?? NO_ACTIVITY), 0);
}

const isMixed = (day: Day): boolean => partsOfDay(day)?.tests === null;

/**
 * Compare des jours entiers : ceux de la période, sauf aujourd'hui, et les mêmes une période plus
 * tôt. S'il en manque un, si des secrets de test se mêlent à l'un d'eux, ou si la période d'avant est
 * vide, on ne compare pas. Une journée qui sort déjà de l'ordinaire compte quand même : sans elle, un
 * afflux passerait pour « stable ».
 */
function changeOf(history: readonly Day[], length: number, countsToday: boolean, read: Read): number | null {
  const compared = countsToday ? length : length - 1;
  const now = history.slice(-length).slice(0, compared);
  const before = history.slice(-2 * length, -length).slice(0, compared);
  const whole = [...now.slice(0, length - 1), ...before];
  if (before.length < compared || !whole.every(({ complete }) => complete) || [...now, ...before].some(isMixed)) return null;
  const reference = sum(before, read);
  return reference === 0 ? null : sum(now, read) / reference - 1;
}

/** Le pire jour est le plus récent, si plusieurs se valent. */
function failuresOf(days: readonly PeriodDay[]): Period["failures"] {
  const total = days.reduce((failed, day) => failed + day.failed, 0);
  return total === 0 ? null : { total, worst: days.reduce((worst, day) => (day.failed >= worst.failed ? day : worst)) };
}

export function periodOf(history: readonly Day[], length: PeriodLength): Period {
  const days = history.slice(-length);
  const known = days.some(({ totals }) => totals !== null);
  const countsToday = isTodayUnusual(history);
  const measured = (read: Read): MeasuredPeriod => ({
    sum: known ? sum(days, read) : null,
    change: changeOf(history, length, countsToday, read),
  });
  const ended = (name: Ending) => sum(days, ({ endings }) => endings[name]);
  const shown = days.map((day): PeriodDay => {
    const { visitors, tests } = partsOfDay(day) ?? { visitors: null, tests: null };
    return {
      day: day.day,
      values: visitors === null ? null : { creations: READ.creations(visitors), opened: READ.opened(visitors), bytes: READ.bytes(visitors) },
      requests: visitors?.requests ?? 0,
      tests: tests ?? NO_ACTIVITY,
      mixed: isMixed(day),
      failed: failedActions(day.totals?.failures ?? NO_FAILURES),
    };
  });
  return {
    days: shown,
    measures: { creations: measured(READ.creations), opened: measured(READ.opened), bytes: measured(READ.bytes) },
    countsToday,
    endings: { opened: ended("opened"), expired: ended("expired"), withdrawn: ended("withdrawn"), attempts: ended("attempts") },
    ended: ENDINGS.reduce((total, name) => total + ended(name), 0),
    requests: sum(days, ({ requests }) => requests),
    origins: originsOf(days),
    tests: { creations: sum(days, READ.creations, "tests"), requests: sum(days, ({ requests }) => requests, "tests") },
    mixedUntil: days.findLast(isMixed)?.day ?? null,
    failures: failuresOf(shown),
  };
}
