/** Les mots et les nombres du tableau de bord, dans les deux langues, pour chaque situation qu'il sait dire. */
import { describe, expect, it } from "vitest";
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
import { GONE_REASONS, REQUEST_GONE_REASONS } from "../../../src/shared/protocol";
import { stillFrench, strings, type Texts, untidy } from "../support/texts";

type Locale = (typeof projectConfig.locales)[number];

const NBSP = "\u00a0";
const AT = new Date(2026, 11, 20, 8, 20).getTime();

const WHENS = ["today", "yesterday"] as const;
const SILENCES = ["pending", "unknown"] as const;

const ACTIVITY_CHECKS: ActivityCheck[] = [
  ...SILENCES.flatMap((state): ActivityCheck[] => [{ name: "budget", state }, { name: "usage", state }]),
  { name: "budget", state: "fine", share: 0.02 },
  { name: "usage", state: "fine" },
  { name: "usage", state: "later" },
  ...WHENS.flatMap((when): ActivityCheck[] => [
    ...(["near", "reached"] as const).flatMap((kind) =>
      (["creations", "bytes"] as const).map((budget): ActivityCheck => ({ name: "budget", state: "problem", kind, budget, used: 2_500, when })),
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
  const { today, usage, endings } = activity;
  const calls = {
    verdicts: VERDICTS.map((verdict) => app.verdict(verdict, "x")),
    dates: [app.updated(AT), app.stale(AT), today.reset(), health.version.since(AT)],
    problems: PROBLEMS.map(build(problemMessages, locale)),
    activity: ACTIVITY_CHECKS.map(activity.check),
    health: HEALTH_CHECKS.map(health.check),
    counts: [0, 1, 2, 1_500].flatMap((value) => [today.created(value), today.opened(value), today.yesterday(value), endings.total(value, 7), health.waiting.count(value)]),
    usage: [today.of("1", "2"), usage.days(30), usage.comparison(7, false), usage.comparison(7, true)],
    strips: [0, 1, 4].flatMap((some) => [0, 1, 4].map((failed) => health.strip.summary({ passed: some, failed, absent: some }))),
    outcomes: (["secret", "request"] as const).flatMap((kind) => ERASURES.map((erasure) => report.outcome(kind, erasure))),
  };
  return [...strings(app, "app"), ...strings(entrance, "entrance"), ...strings(activity, "activity"), ...strings(health, "health"), ...strings(report, "report"), ...strings(calls, "calls")];
}

describe("textes du tableau de bord", () => {
  it.each(projectConfig.locales)("n'ont aucun texte vide ni d'espace en trop (%s)", (locale) => {
    expect(untidy(everyText(locale))).toEqual([]);
  });

  it("ne laissent pas de français dans l'anglais", () => {
    expect(stillFrench(everyText("en"))).toEqual([]);
  });

  it("donnent à chaque problème son explication", () => {
    for (const locale of projectConfig.locales) {
      const activity = build(activityMessages, locale);
      const health = build(healthMessages, locale);
      const words = [...ACTIVITY_CHECKS.map((check) => [check, activity.check(check)] as const), ...HEALTH_CHECKS.map((check) => [check, health.check(check)] as const)];
      for (const [check, { label, explain }] of words) {
        expect(explain !== undefined, `${locale} ${JSON.stringify(check)}`).toBe(check.state === "problem");
        // Le libellé d'un problème sert de titre à la page, qui y ajoute son point.
        expect(label, locale).not.toMatch(/[.!?]$/);
      }
    }
  });

  it("accordent les nombres comme chaque langue le fait", () => {
    const fr = build(activityMessages, "fr");
    const en = build(activityMessages, "en");
    expect([0, 1, 2].map(fr.today.created)).toEqual(["secret créé", "secret créé", "secrets créés"]);
    expect([0, 1, 2].map(en.today.created)).toEqual(["secrets created", "secret created", "secrets created"]);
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
