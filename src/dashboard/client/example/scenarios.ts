/**
 * Des données inventées, toujours les mêmes, pour voir chaque état du tableau sans attendre
 * qu'il arrive. Elles passent par les mêmes ports que les vraies.
 */
import { type Activity, type CountedDay, type Countries, type DayTotals, type Failures, NO_ACTIVITY, NO_ENDINGS, NO_FAILURES, TOR_COUNTRY, UNKNOWN_COUNTRY } from "../../../shared/daily-totals";
import { lastUtcDays } from "../../../shared/day";
import type { TotalsReader } from "../features/activity/ports";
import type { Refusal } from "../features/entrance/ports";
import type { RepositoryReader, RepositoryState, Run, SiteProbe } from "../features/health/ports";
import { type Problem, SourceError } from "../core/problem";
import { projectConfig } from "../../../project/config/index";

export interface Scenario {
  readonly totals: TotalsReader["read"];
  readonly site: SiteProbe["probe"];
  readonly repository: RepositoryReader["read"];
  /** La porte ; sans elle, le tableau est déjà ouvert. */
  readonly door?: {
    /** Fermée, ouverte avec un lien de création, ou ouverte pour ce nombre de millisecondes. */
    readonly state: "closed" | "creating" | { readonly openForMs: number };
    /** Ce que répondent les premiers essais, dans l'ordre ; les suivants réussissent. */
    readonly refusals?: readonly (Refusal | Problem)[];
  };
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** De quoi voir le tableau attendre, sans s'impatienter. */
const LATENCY_MS = 600;

const pause = () => new Promise((resolve) => setTimeout(resolve, LATENCY_MS));

async function answer<T>(value: T): Promise<T> {
  await pause();
  return value;
}

const failing = (problem: Problem) => async (): Promise<never> => {
  await pause();
  throw new SourceError(problem);
};

const silent = (): Promise<never> => new Promise(() => undefined);

/** Une suite qui a l'air du hasard, et toujours la même. */
function sequence(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/** Le contrôle quotidien crée un texte et un petit fichier, et les ouvre aussitôt. */
const DAILY_CHECK: Activity = { creations: 2, requests: 0, bytes: projectConfig.limits.countedPartMinBytes, endings: { ...NO_ENDINGS, opened: 2 } };

/** Ce que compte le service : la journée des visiteurs, et ces secrets de test, qui ne viennent d'aucun pays. */
function counted({ creations, requests = 0, bytes, endings, failures = NO_FAILURES, calls = 0, countries = {} }: DayTotals, checks = DAILY_CHECK): DayTotals {
  const both = (name: keyof Activity["endings"]) => endings[name] + checks.endings[name];
  return {
    creations: creations + checks.creations,
    requests: requests + checks.requests,
    bytes: bytes + checks.bytes,
    endings: { opened: both("opened"), expired: both("expired"), withdrawn: both("withdrawn"), attempts: both("attempts") },
    failures,
    calls,
    checks,
    countries,
  };
}

/** D'où l'on crée d'habitude, sur cent secrets et demandes. */
const USUAL: Countries = { FR: 60, BE: 13, CH: 9, CA: 7, US: 5, DE: 2, SN: 2, [TOR_COUNTRY]: 1, [UNKNOWN_COUNTRY]: 1 };
const HUNDRED = Object.entries(USUAL).flatMap(([country, count]) => Array<string>(count).fill(country));

/** Autant de secrets et de demandes, chacun de son pays. */
function fromAnywhere(created: number, next: () => number): Countries {
  const countries: Record<string, number> = {};
  for (let left = created; left > 0; left--) {
    const country = HUNDRED[Math.floor(next() * HUNDRED.length)] ?? UNKNOWN_COUNTRY;
    countries[country] = (countries[country] ?? 0) + 1;
  }
  return countries;
}

/** Une journée ordinaire : moins de monde le week-end, un peu plus chaque semaine, et une demande de secret pour huit envois. */
function ordinary(day: string, progress: number, next: () => number): DayTotals {
  const weekend = [0, 6].includes(new Date(day).getUTCDay());
  const creations = Math.round((weekend ? 30 : 58) * (0.75 + 0.5 * next()) * (1 + progress * 0.6));
  const expired = Math.round(creations * (0.08 + 0.08 * next()));
  const withdrawn = Math.round(creations * 0.06 * next());
  const attempts = next() > 0.8 ? 1 : 0;
  const requests = Math.round(creations / 8);
  return counted({
    creations,
    requests,
    bytes: Math.round(creations * (0.6 + 1.2 * next()) * 2_400_000),
    endings: { opened: Math.max(creations - expired - withdrawn - attempts - Math.round(3 * next()), 0), expired, withdrawn, attempts },
    // Un tirage à part, qui ne change rien aux autres nombres.
    countries: fromAnywhere(creations + requests, sequence(creations)),
  });
}

const COUNTED = projectConfig.limits.totalsDays;

/** Les derniers jours, comptés depuis `since` jours ; `today` remplace la journée en cours. */
function days(since: number, today: DayTotals): readonly CountedDay[] {
  const next = sequence(19);
  return lastUtcDays(Date.now(), COUNTED).map((day, index) => {
    const totals = ordinary(day, index / COUNTED, next);
    if (index === COUNTED - 1) return { day, totals: since === 0 ? null : today };
    return { day, totals: index >= COUNTED - since ? totals : null };
  });
}

/** Les mêmes jours, avec des erreurs du service : il y a combien de jours, et ce que voulaient les visiteurs. */
function withFailures(all: readonly CountedDay[], daysAgo: Readonly<Record<number, Partial<Failures>>>): readonly CountedDay[] {
  return all.map(({ day, totals }, index) => ({ day, totals: totals === null ? null : { ...totals, failures: { ...NO_FAILURES, ...daysAgo[all.length - 1 - index] } } }));
}

/** Les mêmes jours, avant que le service ne distingue les secrets de test et les pays, sauf aujourd'hui. */
function mixed(all: readonly CountedDay[]): readonly CountedDay[] {
  return all.map(({ day, totals }, index) => {
    if (totals === null || index === all.length - 1) return { day, totals };
    const { creations, requests = 0, bytes, endings, failures = NO_FAILURES } = totals;
    return { day, totals: { creations, requests, bytes, endings, failures } };
  });
}

const reading = (all: readonly CountedDay[]): TotalsReader["read"] => (count) => answer(all.slice(-count));

const QUIET_DAY = counted({
  creations: 42,
  requests: 5,
  bytes: 148_000_000,
  endings: { opened: 29, expired: 5, withdrawn: 1, attempts: 0 },
  calls: 1_250,
  countries: { FR: 29, BE: 6, CH: 4, CA: 4, US: 2, DE: 1, [TOR_COUNTRY]: 1 },
});
const BUSY_DAY = counted({
  creations: 2_230,
  requests: 310,
  bytes: 1_920_000_000,
  endings: { opened: 310, expired: 6, withdrawn: 2, attempts: 12 },
  calls: 82_250,
  countries: { US: 2_301, FR: 142, BE: 31, GB: 27, CA: 22, CH: 17 },
});
/** Des essais avant de mettre en ligne, en plus du contrôle quotidien. */
const TRIALS: Activity = { creations: 14, requests: 2, bytes: 48_000_000, endings: { ...NO_ENDINGS, opened: 12, withdrawn: 1 } };
const FIRST_DAYS = counted({ creations: 7, requests: 0, bytes: 12_400_000, endings: { ...NO_ENDINGS, opened: 4, withdrawn: 1 }, countries: { FR: 5, BE: 2 } }, TRIALS);
const NOBODY_YET = counted(NO_ACTIVITY, TRIALS);

const SOURCE = projectConfig.sourceUrl ?? "";
const run = (daysAgo: number, passed = true): Run => ({ at: Date.now() - daysAgo * DAY_MS - 4 * HOUR_MS, passed, url: `${SOURCE}/actions` });

/** Un contrôle par jour depuis `count` jours ; `failed` et `absent` : il y a combien de jours. */
function runs(count: number, failed: readonly number[] = [], absent: readonly number[] = []): readonly Run[] {
  return Array.from({ length: count }, (_, ago) => ago)
    .filter((ago) => !absent.includes(ago))
    .map((ago) => run(ago, !failed.includes(ago)));
}

function online(sinceDays: number, latestDays: number, waiting: number, checks: readonly Run[]): RepositoryState {
  const at = Date.now() - latestDays * DAY_MS;
  const deployment = { at, commit: "bff1c65a0d3e4f52b7c8916e2d5f0a4c3b7e9d18", waiting, compareUrl: `${SOURCE}/compare` };
  return { deployment, onlineSince: Date.now() - sinceDays * DAY_MS, checks, tests: run(latestDays) };
}

const NEVER_ONLINE: RepositoryState = { deployment: null, onlineSince: null, checks: [], tests: run(0) };
const NETWORK = failing({ name: "network" });
const answering = () => answer({ answers: true, status: 200 });

const CALM_DAYS = days(COUNTED, QUIET_DAY);
const CALM = { totals: reading(CALM_DAYS), site: answering, repository: () => answer(online(47, 12, 3, runs(47, [9], [21, 20]))) };

/** Le nom de chaque scénario se met à la fin de l'adresse : `/example#alerte`. */
export const SCENARIOS = {
  calme: CALM,
  alerte: { totals: reading(days(COUNTED, BUSY_DAY)), site: answering, repository: () => answer(online(47, 12, 0, runs(47, [0]))) },
  // Une seule erreur, puis une vraie panne, qui avait eu des signes avant-coureurs.
  accroc: { ...CALM, totals: reading(withFailures(CALM_DAYS, { 0: { open: 1 } })) },
  erreurs: { ...CALM, totals: reading(withFailures(CALM_DAYS, { 0: { create: 14, open: 6, download: 1 }, 1: { create: 2 }, 11: { create: 3, other: 1 } })) },
  nouveau: { totals: reading(mixed(days(3, FIRST_DAYS))), site: answering, repository: () => answer(online(3, 3, 0, runs(3))) },
  // Rien que des secrets de test : le site n'a pas encore servi à quelqu'un.
  essais: { totals: reading(days(1, NOBODY_YET)), site: answering, repository: () => answer(online(1, 1, 0, runs(1))) },
  vide: { totals: reading(days(0, QUIET_DAY)), site: () => answer({ answers: false, status: null }), repository: () => answer(NEVER_ONLINE) },
  partiel: { totals: reading(days(COUNTED, QUIET_DAY)), site: answering, repository: () => failing({ name: "limited", until: Date.now() + 25 * 60 * 1000 })() },
  panne: { totals: NETWORK, site: NETWORK, repository: NETWORK },
  attente: { totals: silent, site: silent, repository: silent },
  entree: { ...CALM, door: { state: "closed" } },
  creation: { ...CALM, door: { state: "creating" } },
  session: { ...CALM, door: { state: { openForMs: 3000 } } },
  // Un essai après l'autre, chaque refus que la porte sait dire.
  refus: { ...CALM, door: { state: "closed", refusals: ["cancelled", "no-passkey", "unknown-passkey", "not-accepted", "unsupported", { name: "network" }] } },
  lien: { ...CALM, door: { state: "creating", refusals: ["cancelled", "link-over"] } },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;
