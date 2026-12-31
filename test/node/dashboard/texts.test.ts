/** Les mots et les nombres du tableau de bord, dans les deux langues, pour chaque situation qu'il sait dire. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { regionalTag } from "../../../src/client/i18n/locale";
import { appMessages } from "../../../src/dashboard/client/app/messages";
import type { Verdict } from "../../../src/dashboard/client/app/verdict";
import type { Problem } from "../../../src/dashboard/client/core/problem";
import { problemMessages } from "../../../src/dashboard/client/core/problem-messages";
import { roundTicks } from "../../../src/dashboard/client/design-system/scale";
import { activityMessages } from "../../../src/dashboard/client/features/activity/messages";
import type { ActivityCheck } from "../../../src/dashboard/client/features/activity/usecases/activity-checks";
import { entranceMessages } from "../../../src/dashboard/client/features/entrance/messages";
import { healthMessages } from "../../../src/dashboard/client/features/health/messages";
import type { HealthCheck } from "../../../src/dashboard/client/features/health/usecases/health-checks";
import { reportMessages } from "../../../src/dashboard/client/features/report/messages";
import type { BoardDictionary } from "../../../src/dashboard/client/i18n/dictionary";
import { createBoardFormat } from "../../../src/dashboard/client/i18n/format";
import { projectConfig } from "../../../src/project/config";
import { type Failures, NO_FAILURES, TOR_COUNTRY, UNKNOWN_COUNTRY } from "../../../src/shared/daily-totals";
import { utcDay } from "../../../src/shared/day";
import { GONE_REASONS, REQUEST_GONE_REASONS } from "../../../src/shared/protocol";
import { stillFrench, strings, type Texts, untidy } from "../support/texts";

type Locale = (typeof projectConfig.locales)[number];

const NBSP = "\u00a0";
const AT = new Date(2026, 11, 20, 8, 20).getTime();

const WHENS = ["today", "yesterday"] as const;
const SILENCES = ["pending", "unknown"] as const;

/** De ce qu'un seul visiteur rencontre à ce que le service ne compte même plus. */
const FAILURES: Failures[] = [
  { ...NO_FAILURES, open: 1 },
  { ...NO_FAILURES, other: 2 },
  { create: 8, open: 3, download: 1, other: 4 },
  { ...NO_FAILURES, create: projectConfig.limits.countedFailures },
];

const ACTIVITY_CHECKS: ActivityCheck[] = [
  ...SILENCES.flatMap((state): ActivityCheck[] => [{ name: "failures", state }, { name: "budget", state }, { name: "usage", state }]),
  { name: "failures", state: "fine" },
  { name: "failures", state: "later" },
  ...FAILURES.flatMap((failures): ActivityCheck[] => [{ name: "failures", state: "notice", failures, when: "today" }, ...WHENS.map((when): ActivityCheck => ({ name: "failures", state: "problem", failures, when }))]),
  { name: "budget", state: "fine", share: 0.02 },
  { name: "usage", state: "fine" },
  { name: "usage", state: "later" },
  ...WHENS.flatMap((when): ActivityCheck[] => [
    ...(["near", "reached"] as const).flatMap((kind) =>
      (["creations", "bytes", "calls"] as const).map((budget): ActivityCheck => ({ name: "budget", state: "problem", kind, budget, used: 2_500, when })),
    ),
    { name: "usage", state: "problem", kind: "unusual", creations: 900, ordinary: 41.5, when },
    { name: "usage", state: "problem", kind: "attempts", destroyed: 12, when },
  ]),
];

const HEALTH_CHECKS: HealthCheck[] = [
  ...SILENCES.flatMap((state): HealthCheck[] => [{ name: "site", state }, { name: "integrity", state }, { name: "tests", state }]),
  { name: "site", state: "fine" },
  { name: "site", state: "later" },
  { name: "site", state: "problem", status: 503 },
  { name: "site", state: "problem", status: null },
  { name: "integrity", state: "fine", at: AT },
  { name: "integrity", state: "later", online: true },
  { name: "integrity", state: "later", online: false },
  { name: "integrity", state: "problem", kind: "failed", at: AT, url: "" },
  { name: "integrity", state: "problem", kind: "late", at: AT },
  { name: "integrity", state: "problem", kind: "late", at: null },
  { name: "tests", state: "fine" },
  { name: "tests", state: "later" },
  { name: "tests", state: "problem", url: "" },
  { name: "contact", state: "problem", expires: AT },
];

const WORST = { name: "tests", state: "problem", url: "" } as const;
const VERDICTS: Verdict[] = [
  ...(["checking", "unreachable", "offline", "partial", "fine"] as const).map((name) => ({ name })),
  ...(["fine", "pending", "unknown"] as const).flatMap((rest) => [0, 1, 3].map((others) => ({ name: "problem" as const, worst: WORST, others, rest }))),
];

/** Des secrets de test, des demandes de test, ou les deux. */
const TESTS = [{ creations: 1, requests: 0 }, { creations: 16, requests: 0 }, { creations: 0, requests: 2 }, { creations: 14, requests: 1 }];

const PROBLEMS: Problem[] = [{ name: "network" }, { name: "limited", until: AT }, { name: "refused", status: 0 }, { name: "refused", status: 500 }];
const ERASURES = [{ erased: true, reason: null }, ...[...GONE_REASONS, ...REQUEST_GONE_REASONS, null].map((reason) => ({ erased: false, reason }))];

function build<M>(dictionary: BoardDictionary<M>, locale: Locale): M {
  return dictionary[locale](createBoardFormat(locale, regionalTag(locale, [])));
}

/** Tous les textes du tableau, ceux qui dépendent d'un nombre ou d'une date compris. */
function everyText(locale: Locale): Texts {
  const app = build(appMessages, locale);
  const entrance = build(entranceMessages, locale);
  const activity = build(activityMessages, locale);
  const health = build(healthMessages, locale);
  const report = build(reportMessages, locale);
  const { today, usage, origins, endings } = activity;
  const calls = {
    verdicts: VERDICTS.map((verdict) => app.verdict(verdict, "x")),
    dates: [app.updated(AT), app.stale(AT), today.reset(), health.version.since(AT)],
    problems: PROBLEMS.map(build(problemMessages, locale)),
    activity: ACTIVITY_CHECKS.map(activity.check),
    health: HEALTH_CHECKS.map(health.check),
    counts: [0, 1, 2, 1_500].flatMap((value) => [today.opened(value), today.requests(value), endings.total(value, 7), health.waiting.count(value)]),
    mixed: [true, false].flatMap((mixed) => [0, 1, 2].flatMap((value) => [today.created(value, mixed), today.yesterday(value, mixed)])),
    tests: [...TESTS.flatMap((tests) => [today.tests(tests), usage.tests.said(tests), usage.tests.period(tests)]), usage.tests.until("2026-12-23"), usage.tests.until(utcDay(Date.now()))],
    origins: [
      ...[0, 1, 2, 1_500].flatMap((created) => [null, "2026-12-23", utcDay(Date.now())].map((since) => origins.total(created, 7, since))),
      ...["FR", "US", TOR_COUNTRY, UNKNOWN_COUNTRY].map(origins.country),
      origins.others(2),
    ],
    usage: [today.of("1", "2"), usage.days(30), usage.comparison(7, false), usage.comparison(7, true)],
    failures: [1, 3, projectConfig.limits.countedFailures].flatMap((failed) => [
      usage.failures.count(failed),
      usage.failures.said(failed),
      ...[failed, failed + 4].map((total) => usage.failures.period(total, { day: "2026-12-23", failed }, 7)),
    ]),
    requests: [1, 5].map((total) => usage.requests.period(total, 7)),
    strips: [0, 1, 4].flatMap((some) => [0, 1, 4].map((failed) => health.strip.summary({ passed: some, failed, absent: some }))),
    outcomes: (["secret", "request"] as const).flatMap((kind) => ERASURES.map((erasure) => report.outcome(kind, erasure))),
  };
  return [...strings(app, "app"), ...strings(entrance, "entrance"), ...strings(activity, "activity"), ...strings(health, "health"), ...strings(report, "report"), ...strings(calls, "calls")];
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("textes du tableau de bord", () => {
  it.each(projectConfig.locales)("n'ont aucun texte vide ni d'espace en trop (%s)", (locale) => {
    expect(untidy(everyText(locale))).toEqual([]);
  });

  it("ne laissent pas de français dans l'anglais", () => {
    expect(stillFrench(everyText("en"))).toEqual([]);
  });

  it("donnent son explication à chaque problème, et à chaque point à surveiller", () => {
    for (const locale of projectConfig.locales) {
      const activity = build(activityMessages, locale);
      const health = build(healthMessages, locale);
      const words = [...ACTIVITY_CHECKS.map((check) => [check, activity.check(check)] as const), ...HEALTH_CHECKS.map((check) => [check, health.check(check)] as const)];
      for (const [check, { label, explain }] of words) {
        expect(explain !== undefined, `${locale} ${JSON.stringify(check)}`).toBe(check.state === "problem" || check.state === "notice");
        // Le libellé d'un point signalé sert de titre à la page, qui y ajoute son point final.
        expect(label, locale).not.toMatch(/[.!?]$/);
      }
    }
  });

  it("disent ce que voulaient faire les visiteurs, combien n'y sont pas arrivés, et depuis quand", () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 12) });
    const explain = (locale: Locale, failures: Partial<Failures>, when: "today" | "yesterday" = "today") =>
      build(activityMessages, locale).check({ name: "failures", state: "problem", failures: { ...NO_FAILURES, ...failures }, when }).explain?.split(". ")[0]?.replaceAll(NBSP, " ");
    // Le compte part de minuit UTC, dit à l'heure d'ici.
    const midnight = { fr: createBoardFormat("fr", "fr-FR").time(Date.UTC(2026, 11, 23)), en: createBoardFormat("en", "en-US").time(Date.UTC(2026, 11, 23)) };
    expect(explain("fr", { create: 8, open: 3, download: 1 })).toBe(`8 créations, 3 ouvertures et 1 téléchargement ont échoué depuis ${midnight.fr}`);
    expect(explain("en", { create: 8, open: 3, download: 1 })).toBe(`8 creations, 3 openings, and 1 download have failed since ${midnight.en}`);
    expect(explain("fr", { open: 1 })).toBe(`1 ouverture a échoué depuis ${midnight.fr}`);
    expect(explain("en", { open: 1 })).toBe(`1 opening has failed since ${midnight.en}`);
    expect(explain("fr", { create: 6, other: 1 }, "yesterday")).toBe("6 créations et 1 autre action ont échoué hier");
    expect(explain("en", { create: 6, other: 2 }, "yesterday")).toBe("6 creations and 2 other actions failed yesterday");
    expect(explain("fr", { other: 7 }, "yesterday")).toBe("7 actions (voir où en est un lien, l'effacer ou afficher une page) ont échoué hier");
    expect(explain("en", { other: 1 }, "yesterday")).toBe("1 action (checking on a link, erasing it or showing a page) failed yesterday");
    // Au-delà, le service ne compte plus.
    expect(explain("fr", { create: 990, open: 10 }, "yesterday")).toBe("Au moins 990 créations et 10 ouvertures ont échoué hier");
  });

  it("ne disent pas que les erreurs du jour durent encore : le compte n'en sait rien", () => {
    const label = (locale: Locale, when: "today" | "yesterday") => build(activityMessages, locale).check({ name: "failures", state: "problem", failures: { ...NO_FAILURES, create: 9 }, when }).label;
    expect([label("fr", "today"), label("fr", "yesterday")]).toEqual(["Le service a renvoyé des erreurs aujourd'hui", "Le service a renvoyé des erreurs hier"]);
    expect([label("en", "today"), label("en", "yesterday")]).toEqual(["The service returned errors today", "The service returned errors yesterday"]);
  });

  it("disent qu'une réponse déjà envoyée s'ouvre encore, demande effacée ou non, et quoi faire", () => {
    for (const [locale, still, advice] of [["fr", "encore s'ouvrir", /lien de suivi.*changer/], ["en", "still be opened", /status link.*change/]] as const) {
      const { warning, outcome } = build(reportMessages, locale);
      expect(warning.request).toContain(still);
      for (const erased of [true, false]) {
        const { body } = outcome("request", { erased, reason: "cancelled" });
        expect(body).toContain(still);
        expect(body).toMatch(advice);
      }
    }
  });

  it("nomment les pays, et ce qui n'en est pas un", () => {
    const named = (locale: Locale) => ["FR", "US", "CI", TOR_COUNTRY, UNKNOWN_COUNTRY].map(build(activityMessages, locale).origins.country);
    expect(named("fr")).toEqual(["France", "États-Unis", "Côte d’Ivoire", "Réseau Tor", "Pays inconnu"]);
    expect(named("en")).toEqual(["France", "United States", "Côte d’Ivoire", "Tor network", "Unknown country"]);
  });

  it("disent qu'aucun visiteur n'est venu, sans confondre avec un compte qui commence", () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 26, 12) });
    const total = (locale: Locale, created: number, since: string | null) => build(activityMessages, locale).origins.total(created, 7, since).replaceAll(NBSP, " ");
    expect(total("fr", 0, null)).toBe("Aucun visiteur n'a créé de secret ni de demande en 7 jours.");
    expect(total("fr", 0, "2026-12-26")).toBe("Le site compte les pays depuis aujourd'hui : aucun secret ni demande de visiteur pour l'instant.");
    expect(total("fr", 1, null)).toBe("1 secret ou demande en 7 jours");
    expect(total("fr", 48, "2026-12-25")).toBe("48 secrets et demandes. Le site compte les pays depuis le vendredi 25 décembre.");
    expect(total("en", 0, "2026-12-26")).toBe("The site has been counting countries since today: no secret or request from a visitor yet.");
    expect(total("en", 48, "2026-12-25")).toBe("48 secrets and requests. The site has been counting countries since Friday, December 25.");
  });

  it("résument les erreurs d'une période en une phrase, sans nommer un jour qui ne se distingue pas", () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 23, 12) });
    const said = (locale: Locale, total: number, failed: number, day = "2026-12-12") => build(activityMessages, locale).usage.failures.period(total, { day, failed }, 30).replaceAll(NBSP, " ");
    expect(said("fr", 1, 1)).toBe("1 erreur en 30 jours, le samedi 12 décembre.");
    expect(said("fr", 27, 21, "2026-12-23")).toBe("27 erreurs en 30 jours, dont 21 aujourd'hui.");
    expect(said("en", 2, 2, "2026-12-23")).toBe("2 errors in 30 days, today.");
    expect(said("fr", 14, 11)).toBe("14 erreurs en 30 jours, dont 11 le samedi 12 décembre.");
    expect(said("en", 14, 11)).toBe("14 errors in 30 days, 11 of them on Saturday, December 12.");
    expect(said("fr", 3, 1)).toBe("3 erreurs en 30 jours.");
    expect(said("en", 1_004, 1_000)).toBe("At least 1,004 errors in 30 days, 1,000 of them on Saturday, December 12.");
  });

  it("disent que le plafond du jour compte les demandes de secret, et que le graphique ne les compte pas", () => {
    const said = (locale: Locale) => {
      const { check, today, usage } = build(activityMessages, locale);
      const near = check({ name: "budget", state: "problem", kind: "near", budget: "creations", used: 2_500, when: "today" }).explain?.split(". ")[0];
      return [today.creations, near, usage.requests.period(1, 7), usage.requests.period(14, 30)].map((text) => text?.replace(/[\u00a0\u202f]/g, " "));
    };
    const most = (locale: Locale) => projectConfig.limits.daily.creations.toLocaleString(locale).replace(/[\u00a0\u202f]/g, " ");
    expect(said("fr")).toEqual([
      "Secrets et demandes",
      `2 500 secrets et demandes sur ${most("fr")}`,
      "1 demande de secret en 7 jours, comptée à part des secrets créés.",
      "14 demandes de secret en 30 jours, comptées à part des secrets créés.",
    ]);
    expect(said("en")).toEqual([
      "Secrets and requests",
      `2,500 secrets and requests out of ${most("en")}`,
      "1 secret request in 7 days, counted separately from the secrets created.",
      "14 secret requests in 30 days, counted separately from the secrets created.",
    ]);
  });

  it("ne donnent des requêtes que leur part de la limite, puisqu'elles se comptent à peu près", () => {
    const said = (locale: Locale) => [0, 750, 1_000, 82_250].map((calls) => build(activityMessages, locale).today.taken(calls).replace(/[\u00a0\u202f]/g, " "));
    expect(said("fr")).toEqual(["moins de 1 %", "moins de 1 %", "environ 1 %", "environ 82 %"]);
    expect(said("en")).toEqual(["under 1%", "under 1%", "about 1%", "about 82%"]);
  });

  it("disent, un jour chargé, de combien une réponse peut tarder au plus", () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 12) });
    const said = (locale: Locale) => build(activityMessages, locale).today.slowed().replace(/[\u00a0\u202f]/g, " ");
    // Le compte repart de zéro à minuit UTC, que chacun lit à l'heure de son ordinateur.
    for (const [zone, french, english] of [["Europe/Paris", "01:00", "1:00 AM"], ["UTC", "00:00", "12:00 AM"], ["America/New_York", "19:00", "7:00 PM"]] as const) {
      vi.stubEnv("TZ", zone);
      expect([said("fr"), said("en")], zone).toEqual([
        `Les requêtes sont nombreuses aujourd'hui. Pour qu'il en reste jusqu'à ${french}, la réponse à une demande de secret peut mettre jusqu'à 1 heure de plus que d'habitude à s'afficher.`,
        `There are a lot of requests today. So that some are left until ${english}, the answer to a secret request can take up to 1 hour longer than usual to show up.`,
      ]);
    }
  });

  it("disent si un nombre est celui des visiteurs, ou s'il contient des secrets de test", () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 12) });
    const said = (locale: Locale) => {
      const { today, usage } = build(activityMessages, locale);
      const texts = [today.created(3, false), today.created(3, true), today.yesterday(41, false), today.yesterday(41, true)];
      return [...texts, ...TESTS.map(today.tests), usage.tests.until("2026-12-24"), usage.tests.until("2026-12-25")].map((text) => text.replaceAll(NBSP, " "));
    };
    expect(said("fr")).toEqual([
      "secrets créés par des visiteurs",
      "secrets créés",
      "41 créés hier",
      "41 créés hier, tests compris",
      "Sans compter 1 secret de test.",
      "Sans compter 16 secrets de test.",
      "Sans compter 2 demandes de test.",
      "Sans compter 14 secrets et 1 demande de test.",
      "Jusqu'au jeudi 24 décembre, les secrets de test étaient comptés avec les autres.",
      "Aujourd'hui encore, les secrets de test sont comptés avec les autres.",
    ]);
    expect(said("en")).toEqual([
      "secrets created by visitors",
      "secrets created",
      "41 created yesterday",
      "41 created yesterday, tests included",
      "Not counting 1 test secret.",
      "Not counting 16 test secrets.",
      "Not counting 2 test requests.",
      "Not counting 14 test secrets and 1 test request.",
      "Until Thursday, December 24, test secrets were counted with the others.",
      "For today still, test secrets are counted with the others.",
    ]);
  });

  it("accordent les nombres comme chaque langue le fait", () => {
    const fr = build(activityMessages, "fr");
    const en = build(activityMessages, "en");
    expect([0, 1, 2].map((value) => fr.today.created(value, true))).toEqual(["secret créé", "secret créé", "secrets créés"]);
    expect([0, 1, 2].map((value) => en.today.created(value, true))).toEqual(["secrets created", "secret created", "secrets created"]);
    const used = (share: number) => fr.check({ name: "budget", state: "fine", share }).detail;
    expect([0.014, 0.02].map(used)).toEqual([`1${NBSP}% utilisé`, `2${NBSP}% utilisés`]);
  });
});

describe("nombres du tableau de bord", () => {
  const fr = createBoardFormat("fr", "fr-FR");
  const en = createBoardFormat("en", "en-GB");

  it("écrivent une évolution toujours signée, et « stable » quand elle ne se voit pas", () => {
    expect(en.change(0.124)).toBe("+12%");
    expect(en.change(-0.04)).toBe("-4%");
    expect([en.change(0.004), fr.change(-0.004)]).toEqual(["steady", "stable"]);
    expect(en.change(0.005)).toBe("+1%");
  });

  it("ne disent zéro pour cent que lorsqu'il n'y a rien", () => {
    expect([0, 0.004, 0.005, 0.12].map(en.percent)).toEqual(["0%", `<${NBSP}1%`, "1%", "12%"]);
    expect(fr.percent(0.004)).toBe(`<${NBSP}${fr.percent(0.01)}`);
  });

  it("gardent trois chiffres d'une taille, pas plus", () => {
    expect(fr.size(470_123_456)).toBe(`470${NBSP}Mo`);
    expect(en.size(12_444_000)).toBe(`12.4${NBSP}MB`);
  });

  it("disent le jour UTC tel qu'il est écrit, où que l'on soit", () => {
    expect(fr.day("2026-12-23")).toBe("mercredi 23 décembre");
    expect([fr.weekday("2026-12-24"), fr.shortDay("2026-12-24")]).toEqual(["jeu.", "24 déc."]);
  });

  it("disent un instant passé comme on le dirait", () => {
    const now = new Date(2026, 11, 21, 0, 30).getTime();
    expect(fr.moment(now - 60_000, now)).toBe("aujourd'hui à 00:29");
    expect(en.moment(AT, now)).toBe("yesterday at 08:20");
    expect(fr.moment(AT, now + 3 * 86_400_000)).toContain("20 déc");
    expect(fr.shortDate(AT)).toBe("20 déc.");
  });

  it("graduent un graphique en nombres ronds, sans moitié de secret", () => {
    expect(roundTicks(42, true)).toEqual([0, 20, 40]);
    expect(roundTicks(3, true)).toEqual([0, 1, 2, 3]);
    expect(roundTicks(1, true)).toEqual([0, 1]);
    expect(roundTicks(0, true)).toEqual([0]);
    expect(roundTicks(3_000_000, false)).toEqual([0, 1_000_000, 2_000_000, 3_000_000]);
  });
});
