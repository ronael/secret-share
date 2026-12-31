/** Les chiffres du tableau de bord : ce qu'on en garde, ce qui se compare, et ce qui mérite une alerte. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askWorker } from "../../../src/dashboard/client/core/http";
import { HttpTotals } from "../../../src/dashboard/client/features/activity/adapters/http-totals";
import { createActivityStore } from "../../../src/dashboard/client/features/activity/store";
import { activityChecks } from "../../../src/dashboard/client/features/activity/usecases/activity-checks";
import { mergeDays, readDays } from "../../../src/dashboard/client/features/activity/usecases/history";
import { MOST_ROWS } from "../../../src/dashboard/client/features/activity/usecases/origins";
import { periodOf } from "../../../src/dashboard/client/features/activity/usecases/period";
import { dashboardConfig, projectConfig } from "../../../src/project/config";
import { type Activity, type CountedDay, type Countries, type DayTotals, type Failures, NO_ACTIVITY, NO_ENDINGS, NO_FAILURES } from "../../../src/shared/daily-totals";
import { lastUtcDays } from "../../../src/shared/day";

const { totalsDays: KEPT, daily, fileMaxBytes } = projectConfig.limits;
const { alerts } = dashboardConfig;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 12);

/** Sans rien de plus, ce que rend une version du service qui ne compte pas encore ses erreurs, ni les pays, ni les secrets de test à part. */
const mixed = (creations: number, rest: Partial<DayTotals> = {}): DayTotals => ({ creations, bytes: 0, endings: NO_ENDINGS, ...rest });
/** Une journée où tout vient des visiteurs, sauf ce que dit `rest.checks`. */
const made = (creations: number, rest: Partial<DayTotals> = {}): DayTotals => mixed(creations, { checks: NO_ACTIVITY, ...rest });
const failing = (failures: Partial<Failures>) => made(10, { failures: { ...NO_FAILURES, ...failures } });
const destroyed = (attempts: number) => made(10, { endings: { ...NO_ENDINGS, attempts } });

/** Tout ce que garde le service, en finissant par ces jours-là ; les précédents n'étaient pas comptés. */
function kept(...counted: (DayTotals | null)[]): CountedDay[] {
  const missing = KEPT - counted.length;
  return lastUtcDays(NOW, KEPT).map((day, index) => ({ day, totals: counted[index - missing] ?? null }));
}

/** `count` journées ordinaires, puis celles-ci. */
const after = (count: number, ...last: DayTotals[]) => readDays(kept(...Array<DayTotals>(count).fill(made(10)), ...last));

describe("journées", () => {
  it("distinguent un jour sans rien d'un jour où le service ne comptait pas encore", () => {
    const [before, first, empty, today] = readDays(kept(made(5), null, made(7))).slice(-4);
    expect(before).toMatchObject({ totals: null, complete: false });
    // Le premier jour compté a commencé en cours de route, et aujourd'hui n'est pas fini.
    expect(first).toMatchObject({ totals: made(5), complete: false });
    expect(empty).toMatchObject({ totals: made(0, { calls: 0, countries: {} }), complete: true });
    expect(today).toMatchObject({ totals: made(7), complete: false });
  });

  it("tiennent le plus ancien jour gardé pour entier quand il est déjà compté", () => {
    expect(readDays(kept(...Array<DayTotals>(KEPT).fill(made(1))))[0]?.complete).toBe(true);
  });

  it("se complètent sans jamais dépasser ce que garde le service", () => {
    const known = kept(made(1), made(2));
    const tomorrow = { day: "2026-12-24", totals: made(4) };
    const merged = mergeDays(known, [{ day: "2026-12-23", totals: made(3) }, tomorrow]);
    expect(merged).toHaveLength(KEPT);
    expect(merged.slice(-3).map(({ totals }) => totals?.creations)).toEqual([1, 3, 4]);
    expect(merged[0]?.day).toBe(known[1]?.day);
  });
});

describe("relecture des journées", () => {
  beforeEach(() => vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("demande tout la première fois, puis seulement les jours qui ont pu changer", async () => {
    const asked: number[] = [];
    const store = createActivityStore({
      read(count) {
        asked.push(count);
        return Promise.resolve(lastUtcDays(Date.now(), count).map((day) => ({ day, totals: made(1) })));
      },
    });
    await store.history.refresh();
    await store.history.refresh();
    // La page a dormi cinq jours : il faut relire chacun d'eux.
    vi.setSystemTime(NOW + 5 * DAY_MS);
    await store.history.refresh();
    expect(asked).toEqual([KEPT, 2, 6]);
    expect(store.get().figures?.today).toMatchObject({ day: "2026-12-28", totals: made(1), visitors: { creations: 1 }, yesterday: { visitors: { creations: 1 } } });
  });

  it("dit quand le service fait patienter qui attend une réponse : à ce rythme, les requêtes manqueraient", async () => {
    const slowed = async (calls: number) => {
      const store = createActivityStore({ read: (count) => Promise.resolve(lastUtcDays(NOW, count).map((day) => ({ day, totals: made(1, { calls }) }))) });
      await store.history.refresh();
      return store.get().figures?.today.slowed;
    };
    // À midi UTC, 20 000 requêtes en annoncent 40 000 à minuit.
    expect([await slowed(19_999), await slowed(20_000)]).toEqual([false, true]);
  });

  it("remonte paquet après paquet, sans trou ni doublon, même si minuit passe entre deux", async () => {
    const PACKET = 25;
    const served = vi.fn<(path: string) => Promise<Response>>((path) => {
      const { searchParams } = new URL(path, "https://tableau.example");
      const before = searchParams.get("before") ?? "9999-12-31";
      const days = lastUtcDays(Date.now(), KEPT).filter((day) => day < before).slice(-Math.min(Number(searchParams.get("days")), PACKET));
      vi.setSystemTime(NOW + DAY_MS / 2);
      return Promise.resolve(Response.json({ days: days.map((day) => ({ day, totals: null })) }));
    });
    vi.stubGlobal("fetch", served);
    const days = (await new HttpTotals(askWorker).read(KEPT)).map(({ day }) => day);
    vi.unstubAllGlobals();
    // Le plus ancien jour a expiré à minuit : il manque, et rien d'autre.
    expect(days).toEqual(lastUtcDays(NOW, KEPT).slice(1));
    expect(served).toHaveBeenCalledTimes(4);
  });
});

describe("périodes", () => {
  it("additionnent les jours, celui en cours compris", () => {
    const days = after(10, made(3, { bytes: 500, endings: { opened: 4, expired: 2, withdrawn: 1, attempts: 0 } }));
    const period = periodOf(days, 7);
    expect(period.days).toHaveLength(7);
    expect(period.measures.creations.sum).toBe(63);
    expect(period.measures.bytes.sum).toBe(500);
    expect(period.endings).toEqual({ opened: 4, expired: 2, withdrawn: 1, attempts: 0 });
    expect(period.ended).toBe(7);
  });

  it("ne comparent que des jours entiers", () => {
    // Six jours à 12 après des jours à 10 : 20 % de plus, même si aujourd'hui commence à peine.
    const grown = after(20, ...Array<DayTotals>(6).fill(made(12)), made(1));
    expect(periodOf(grown, 7).countsToday).toBe(false);
    expect(periodOf(grown, 7).measures.creations.change).toBeCloseTo(0.2);
    // Personne n'a rien envoyé avant : aucun pourcentage n'a de sens.
    expect(periodOf(grown, 7).measures.bytes.change).toBeNull();
    // Le premier jour compté tombe dans la période d'avant : elle n'est pas entière.
    expect(periodOf(after(12, made(1)), 7).measures.creations.change).toBeNull();
    expect(periodOf(after(13, made(1)), 7).measures.creations.change).toBeNull();
    expect(periodOf(after(14, made(1)), 7).measures.creations.change).toBe(0);
  });

  it("comptent quand même une journée qui sort déjà de l'ordinaire : un afflux n'est pas « stable »", () => {
    const change = (ordinary: number) => periodOf(after(ordinary, made(430)), 7).measures.creations.change;
    expect(periodOf(after(30, made(430)), 7).countsToday).toBe(true);
    // Six jours à 10 et un à 430, contre sept jours à 10 : sept fois plus.
    expect(change(30)).toBeCloseTo(6);
    expect(change(14)).toBeCloseTo(6);
    // Le premier jour compté tombe dans la période d'avant : elle n'est pas entière.
    expect(change(13)).toBeNull();
  });

  it("retiennent les erreurs de la période et son pire jour, le plus récent s'il y en a deux", () => {
    const history = after(30, failing({ create: 9 }), ...Array<DayTotals>(3).fill(made(5)), failing({ open: 2, other: 1 }), failing({ create: 3 }), made(5), failing({}));
    const period = periodOf(history, 7);
    expect(period.days.map(({ failed }) => failed)).toEqual([0, 0, 0, 3, 3, 0, 0]);
    expect(period.failures).toMatchObject({ total: 6, worst: { day: "2026-12-21", failed: 3 } });
    expect(periodOf(history, 30).failures).toMatchObject({ total: 15, worst: { day: "2026-12-16", failed: 9 } });
    expect(periodOf(after(30, failing({})), 7).failures).toBeNull();
  });

  it("comptent les demandes de secret à part des secrets créés, et zéro quand le service ne les distinguait pas", () => {
    const period = periodOf(after(30, made(10, { requests: 4 }), made(12), made(9, { requests: 3 })), 7);
    expect(period.days.map(({ requests }) => requests)).toEqual([0, 0, 0, 0, 4, 0, 3]);
    expect(period.requests).toBe(7);
    expect(period.measures.creations.sum).toBe(4 * 10 + 10 + 12 + 9);
    expect(periodOf(after(30, made(9)), 7).requests).toBe(0);
  });

  it("mettent à part les secrets de test, qu'aucun nombre des visiteurs ne contient", () => {
    const checks: Activity = { creations: 14, requests: 2, bytes: 700, endings: { opened: 11, expired: 1, withdrawn: 1, attempts: 1 } };
    const totals = made(17, { requests: 3, bytes: 900, endings: { opened: 13, expired: 2, withdrawn: 1, attempts: 1 }, checks });
    const period = periodOf(after(30, totals), 7);
    expect(period.measures).toMatchObject({ creations: { sum: 63 }, opened: { sum: 2 }, bytes: { sum: 200 } });
    expect(period).toMatchObject({ requests: 1, endings: { opened: 2, expired: 1, withdrawn: 0, attempts: 0 }, ended: 3, tests: { creations: 14, requests: 2 }, mixedUntil: null });
    expect(period.days.at(-1)).toMatchObject({ values: { creations: 3, opened: 2, bytes: 200 }, requests: 1, tests: { creations: 14, requests: 2 }, mixed: false });
  });

  it("disent jusqu'à quel jour les secrets de test se mêlaient aux autres, et ne comparent pas ces jours-là", () => {
    const checks: Activity = { ...NO_ACTIVITY, creations: 2 };
    const since = (days: number) => periodOf(readDays(kept(...Array<DayTotals>(20).fill(mixed(12)), ...Array<DayTotals>(days).fill(made(12, { checks })))), 7);
    expect(since(0)).toMatchObject({ mixedUntil: "2026-12-23", tests: { creations: 0 }, measures: { creations: { sum: 84, change: null } } });
    // Trois jours les distinguent : les quatre premiers contiennent encore des tests.
    expect(since(3)).toMatchObject({ mixedUntil: "2026-12-20", tests: { creations: 6 }, measures: { creations: { sum: 4 * 12 + 3 * 10, change: null } } });
    expect(since(3).days.map((day) => day.mixed)).toEqual([true, true, true, true, false, false, false]);
    // La période les distingue toute, mais pas celle d'avant.
    expect(since(13)).toMatchObject({ mixedUntil: null, measures: { creations: { change: null } } });
    expect(since(14).measures.creations.change).toBe(0);
  });

  it("disent « rien de compté » plutôt que zéro avant le premier jour", () => {
    const period = periodOf(readDays(kept()), 7);
    expect(period.measures.creations.sum).toBeNull();
    expect(period.days.every(({ values }) => values === null)).toBe(true);
  });
});

describe("provenances", () => {
  const from = (countries: Countries) => made(Object.values(countries).reduce((all, count) => all + count, 0), { countries });
  const origins = (...last: (DayTotals | null)[]) => periodOf(readDays(kept(...last)), 7).origins;

  it("additionnent les jours, pays par pays, du plus grand nombre au plus petit", () => {
    expect(origins(from({ FR: 3, BE: 2 }), null, from({ BE: 2, CH: 3 }))).toEqual({
      total: 10,
      first: [{ country: "BE", count: 4 }, { country: "CH", count: 3 }, { country: "FR", count: 3 }],
      others: null,
      since: null,
    });
  });

  it("rassemblent les pays les moins nombreux quand ils n'ont plus tous leur ligne", () => {
    const shown = Object.fromEntries(["FR", "BE", "CH", "CA", "US"].map((country, index) => [country, 9 - index]));
    expect(Object.keys(shown)).toHaveLength(MOST_ROWS);
    expect(origins(from(shown))).toMatchObject({ total: 35, others: null });
    const { total, first = [], others } = origins(from({ ...shown, DE: 1 })) ?? {};
    expect(first.map(({ country }) => country)).toEqual(["FR", "BE", "CH", "CA"]);
    expect({ total, others }).toEqual({ total: 36, others: { countries: 2, count: 6 } });
  });

  it("disent depuis quel jour le service compte les pays, si c'est pendant la période", () => {
    // Le 20, sans rien, ne prouve pas qu'il les comptait : le 21, il ne le faisait pas encore.
    const started = [made(4), null, made(5), from({ FR: 1 }), from({ FR: 2 })];
    expect(origins(...started)).toMatchObject({ total: 3, since: "2026-12-22" });
    // Cinq jours plus tard, la période est comptée tout entière.
    expect(origins(...started, ...Array<null>(5).fill(null))).toMatchObject({ total: 3, since: null });
  });

  it("distinguent un site sans visiteur d'un service qui ne compte pas encore les pays", () => {
    const checks: Activity = { ...NO_ACTIVITY, creations: 14 };
    expect(origins(made(14, { checks, countries: {} }))).toEqual({ total: 0, first: [], others: null, since: null });
    expect(origins(made(3), made(4))).toBeNull();
    expect(origins()).toBeNull();
  });
});

describe("alertes d'usage", () => {
  const problems = (history: ReturnType<typeof after>) => activityChecks(history).filter(({ state }) => state === "problem");

  it("se taisent un jour ordinaire", () => {
    expect(activityChecks(after(30, made(12, { failures: NO_FAILURES })))).toEqual([
      { name: "failures", state: "fine" },
      { name: "budget", state: "fine", share: 12 / daily.creations },
      { name: "usage", state: "fine" },
    ]);
  });

  it("préviennent avant le plafond du jour, puis quand il est atteint", () => {
    const near = made(Math.ceil(daily.creations * alerts.budgetShare));
    expect(problems(after(0, near))).toMatchObject([{ name: "budget", kind: "near", budget: "creations", when: "today" }]);
    expect(problems(after(0, made(daily.creations)))).toMatchObject([{ kind: "reached", budget: "creations", used: daily.creations }]);
    expect(problems(after(0, made(daily.creations), made(1)))).toMatchObject([{ kind: "reached", when: "yesterday" }]);
  });

  it("comptent les demandes de secret sous le plafond du jour, mais pas dans une journée ordinaire", () => {
    const requests = Math.ceil(daily.creations * alerts.budgetShare) - 10;
    expect(problems(after(30, made(10, { requests })))).toEqual([{ name: "budget", state: "problem", kind: "near", budget: "creations", used: requests + 10, when: "today" }]);
    expect(problems(after(0, made(1, { requests: daily.creations - 1 })))).toMatchObject([{ kind: "reached", used: daily.creations }]);
    expect(activityChecks(after(30, made(10, { requests: 2 })))).toContainEqual({ name: "budget", state: "fine", share: 12 / daily.creations });
  });

  it("tiennent le volume pour atteint dès que le plus gros fichier n'y entre plus", () => {
    const room = daily.bytes - fileMaxBytes;
    expect(problems(after(0, made(1, { bytes: room })))).toMatchObject([{ kind: "near", budget: "bytes" }]);
    expect(problems(after(0, made(1, { bytes: room + 1 })))).toMatchObject([{ kind: "reached", budget: "bytes" }]);
  });

  it("disent les deux plafonds quand les deux sont en cause", () => {
    const full = made(daily.creations, { bytes: daily.bytes });
    expect(problems(after(0, full)).map((check) => check.name === "budget" && check.state === "problem" && check.budget)).toEqual(["creations", "bytes"]);
  });

  it("préviennent quand les requêtes du jour s'épuisent : la création ferme avant la dernière", () => {
    const visited = (calls: number) => made(1, { calls });
    expect(activityChecks(after(0, visited(79_750)))).toContainEqual({ name: "budget", state: "fine", share: 0.7975 });
    expect(problems(after(0, visited(80_000)))).toEqual([{ name: "budget", state: "problem", kind: "near", budget: "calls", used: 80_000, when: "today" }]);
    expect(problems(after(0, visited(90_000)))).toMatchObject([{ kind: "reached", budget: "calls", when: "today" }]);
    expect(problems(after(0, visited(90_000), visited(250)))).toMatchObject([{ kind: "reached", budget: "calls", when: "yesterday" }]);
  });

  it("remarquent une journée qui sort de l'ordinaire, sans qu'une autre journée folle la cache", () => {
    const crowd = made(alerts.unusualCreations);
    expect(problems(after(30, crowd))).toEqual([{ name: "usage", state: "problem", kind: "unusual", creations: crowd.creations, ordinary: 10, when: "today" }]);
    expect(problems(after(30, crowd, made(10)))).toMatchObject([{ kind: "unusual", when: "yesterday" }]);
    expect(problems(after(30, made(900), made(900), made(10), crowd))).toMatchObject([{ kind: "unusual", ordinary: 10, when: "today" }]);
    // Dix fois plus que presque rien reste presque rien.
    expect(problems(after(30, made(alerts.unusualCreations - 1)))).toEqual([]);
  });

  it("comptent aussi les secrets de test : se faire passer pour un contrôle ne cache pas un abus", () => {
    const crowd = made(daily.creations, { checks: { ...NO_ACTIVITY, creations: daily.creations } });
    expect(problems(after(30, crowd))).toMatchObject([
      { name: "budget", kind: "reached", used: daily.creations },
      { name: "usage", kind: "unusual", creations: daily.creations },
    ]);
  });

  it("attendent une semaine avant de dire ce qui est ordinaire", () => {
    expect(activityChecks(after(3, made(900))).at(-1)).toEqual({ name: "usage", state: "later" });
  });

  it("signalent les secrets détruits après trop d'essais, dès le premier jour", () => {
    expect(problems(after(0, destroyed(alerts.attempts)))).toMatchObject([{ kind: "attempts", destroyed: alerts.attempts, when: "today" }]);
    expect(problems(after(30, destroyed(alerts.attempts), made(10)))).toMatchObject([{ kind: "attempts", when: "yesterday" }]);
    expect(problems(after(30, destroyed(alerts.attempts - 1)))).toEqual([]);
    // Avant-hier : il n'y a plus rien à faire.
    expect(problems(after(30, destroyed(alerts.attempts), made(10), made(10)))).toEqual([]);
  });
});

describe("erreurs du service", () => {
  const found = (history: ReturnType<typeof after>) => activityChecks(history).filter(({ name }) => name === "failures");
  const outage = failing({ create: alerts.failures - 1, download: 1 });

  it("se signalent dès la première, et n'alertent que si elles se répètent", () => {
    const one = failing({ open: 1 });
    expect(found(after(3, one))).toEqual([{ name: "failures", state: "notice", failures: one.failures, when: "today" }]);
    expect(found(after(3, failing({ create: alerts.failures - 2, other: 1 })))).toMatchObject([{ state: "notice" }]);
    expect(found(after(3, outage))).toEqual([{ name: "failures", state: "problem", failures: outage.failures, when: "today" }]);
  });

  it("ne reparlent d'hier que si c'était une panne, même quand aujourd'hui commence mal", () => {
    expect(found(after(3, outage, failing({})))).toMatchObject([{ state: "problem", when: "yesterday" }]);
    expect(found(after(3, outage, failing({ open: 1 })))).toMatchObject([{ state: "notice", when: "today" }, { state: "problem", when: "yesterday" }]);
    expect(found(after(3, outage, outage))).toMatchObject([{ state: "problem", when: "today" }]);
    expect(found(after(3, failing({ open: 1 }), failing({})))).toEqual([{ name: "failures", state: "fine" }]);
    // Avant-hier : il n'y a plus rien à faire.
    expect(found(after(3, outage, failing({}), failing({})))).toEqual([{ name: "failures", state: "fine" }]);
  });

  it("ne promettent pas « aucune erreur » tant que le service en ligne ne les compte pas", () => {
    const later = [{ name: "failures", state: "later" }];
    expect(found(after(30, made(12)))).toEqual(later);
    expect(found(readDays(kept()))).toEqual(later);
    // Rien encore aujourd'hui, mais hier dit que ce service compte.
    expect(found(readDays(kept(failing({}), null)))).toEqual([{ name: "failures", state: "fine" }]);
  });
});
