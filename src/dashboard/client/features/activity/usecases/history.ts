/** Les journées du service, relues au fil du temps et rangées pour l'écran. */
import { projectConfig } from "../../../../../project/config/index";
import { type CountedDay, type DayTotals, NO_ACTIVITY } from "../../../../../shared/daily-totals";
import type { TotalsReader } from "../ports";

const DAY_MS = 24 * 60 * 60 * 1000;
const KEPT = projectConfig.limits.totalsDays;
/** Une journée où rien ne s'est passé, ni pour des visiteurs, ni pour un test. */
export const NOTHING: DayTotals = { ...NO_ACTIVITY, calls: 0, checks: NO_ACTIVITY, countries: {} };

/** Combien de jours relire : la veille et le jour en cours, davantage si la page a dormi plusieurs jours. */
function daysToReread(known: readonly CountedDay[], now: number): number {
  const last = known.at(-1);
  if (last === undefined) return KEPT;
  const elapsed = Math.floor((now - Date.parse(last.day)) / DAY_MS);
  return Math.min(Math.max(elapsed + 1, 2), KEPT);
}

/** Les jours connus, mis à jour par ceux qu'on vient de relire, sans dépasser ce que garde le service. */
export function mergeDays(known: readonly CountedDay[], fresh: readonly CountedDay[]): readonly CountedDay[] {
  const byDay = new Map([...known, ...fresh].map((day) => [day.day, day]));
  return [...byDay.values()].toSorted((a, b) => a.day.localeCompare(b.day)).slice(-KEPT);
}

/** Lit d'abord tout ce que garde le service, puis seulement les jours qui ont pu changer. */
export function createHistory(reader: TotalsReader): (known: readonly CountedDay[] | undefined) => Promise<readonly CountedDay[]> {
  return async (known) => {
    if (known === undefined) return reader.read(KEPT);
    return mergeDays(known, await reader.read(daysToReread(known, Date.now())));
  };
}

/** Une journée telle que l'écran la lit. */
export interface Day {
  readonly day: string;
  /** Null : le service ne comptait pas encore. Un jour sans rien, lui, vaut zéro. */
  readonly totals: DayTotals | null;
  /** Comptée du premier au dernier instant : elle se compare à une autre. */
  readonly complete: boolean;
}

/**
 * Avant le premier jour compté, on ne sait rien ; depuis, un jour sans total est un vrai zéro.
 * Ce premier jour et celui en cours ne sont pas entiers. Si le premier jour gardé est déjà
 * compté, le service comptait sans doute avant lui : il est alors entier.
 */
export function readDays(counted: readonly CountedDay[]): readonly Day[] {
  const first = counted.findIndex(({ totals }) => totals !== null);
  return counted.map(({ day, totals }, index) => {
    if (first === -1 || index < first) return { day, totals: null, complete: false };
    const started = index > first || first === 0;
    return { day, totals: totals ?? NOTHING, complete: started && index < counted.length - 1 };
  });
}
