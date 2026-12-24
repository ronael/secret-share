/** D'où viennent les secrets et les demandes des visiteurs, pendant une période. */
import type { Countries } from "../../../../../shared/daily-totals";
import type { Day } from "./history";

/** Au-delà, les pays les moins nombreux partagent la dernière ligne. */
export const MOST_ROWS = 5;

export interface CountryCount {
  /** Deux lettres, `TOR_COUNTRY` ou `UNKNOWN_COUNTRY`. */
  readonly country: string;
  readonly count: number;
}

export interface Origins {
  readonly total: number;
  /** Les premiers pays, du plus grand nombre au plus petit. */
  readonly first: readonly CountryCount[];
  /** Ceux qui n'ont pas leur ligne, ensemble ; null s'ils l'ont tous. */
  readonly others: { readonly countries: number; readonly count: number } | null;
  /** Le jour où le service a commencé à compter les pays, si c'est pendant la période ; ce qui précède n'est pas ici. */
  readonly since: string | null;
}

function add(sums: Map<string, number>, countries: Countries): Map<string, number> {
  for (const [country, count] of Object.entries(countries)) sums.set(country, (sums.get(country) ?? 0) + count);
  return sums;
}

/** Null : rien n'est compté pendant ces jours-là, ou le service ne compte pas encore les pays. */
export function originsOf(days: readonly Day[]): Origins | null {
  const start = days.findLastIndex(({ totals }) => totals !== null && totals.countries === undefined) + 1;
  const counted = days.slice(start);
  if (counted.every(({ totals }) => totals === null)) return null;

  const sums = counted.reduce((all, { totals }) => add(all, totals?.countries ?? {}), new Map<string, number>());
  const countries = [...sums]
    .map(([country, count]): CountryCount => ({ country, count }))
    .toSorted((left, right) => right.count - left.count || left.country.localeCompare(right.country));
  const first = countries.length > MOST_ROWS ? countries.slice(0, MOST_ROWS - 1) : countries;
  const rest = countries.slice(first.length);
  const total = (some: readonly CountryCount[]) => some.reduce((all, { count }) => all + count, 0);
  return {
    total: total(countries),
    first,
    others: rest.length === 0 ? null : { countries: rest.length, count: total(rest) },
    since: start === 0 ? null : (counted[0]?.day ?? null),
  };
}
