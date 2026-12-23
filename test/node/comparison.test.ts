/**
 * La comparaison avec d'autres services : des faits sur des tiers, que le site publie. Ce test refuse
 * une réponse sans source ou sans l'une des langues, et les nôtres quand les réglages les démentent.
 * Que les pages montrent bien ces réponses-là : test/node/public-pages.test.ts.
 * Une instance qui ne la publie pas n'a rien à vérifier : ces faits parlent de l'original.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareMessages } from "../../src/client/features/compare/messages";
import { landingMessages } from "../../src/client/features/landing/messages";
import { createFormat } from "../../src/client/i18n/format";
import { type Locale, regionalTag } from "../../src/client/i18n/locale";
import { CHECKED_ON, ELSEWHERE, type Fact, QUESTIONS, type QuestionId, SERVICES, UNREAD } from "../../src/project/comparison";
import { isPublished, projectConfig } from "../../src/project/config";
import { stillFrench, strings, type Texts, untidy } from "./support/texts";

const { locales, limits, ttl, pages, sourceUrl } = projectConfig;
const questions = Object.keys(QUESTIONS) as QuestionId[];
const [ours, ...others] = SERVICES;
if (ours === undefined) throw new Error("la comparaison a perdu notre colonne");

/** Tout ce que la comparaison affirme, avec sa place : ce qu'est chaque service, ses réponses, puis les services cités à part. */
const facts: readonly (readonly [place: string, fact: Fact])[] = [
  ...SERVICES.flatMap(({ name, url, kind, answers }) => [
    [`${name}, ce que c'est`, { ...kind, source: url }] as const,
    ...questions.map((id) => [`${name}, ${id}`, answers[id]] as const),
  ]),
  ...ELSEWHERE.flatMap(({ name, facts: known }) => known.map((fact, index) => [`${name}, fait ${index + 1}`, fact] as const)),
];

/** Les mêmes, dans une langue, avec leurs versions courtes, les questions et les textes autour. */
function everyText(locale: Locale): Texts {
  const format = createFormat(locale, regionalTag(locale, []));
  return [
    ...SERVICES.flatMap(({ name, kind, answers }) => [[`${name}.kind`, kind[locale]] as const, ...Object.entries(answers).flatMap(([id, { short, ...answer }]) => strings([answer[locale], short?.[locale]], `${name}.${id}`))]),
    ...ELSEWHERE.flatMap(({ name, facts: known }) => strings(known.map((fact) => fact[locale]), name)),
    ["UNREAD", UNREAD[locale]],
    ...Object.entries(QUESTIONS).flatMap(([id, { short, ...question }]) => strings([question[locale], short?.[locale]], id)),
    ...strings(compareMessages[locale](format), "compare"),
    ...strings(landingMessages[locale](format).compare, "landing"),
    ...strings(pages.compare[locale], "page"),
  ];
}

describe.runIf(isPublished("compare"))("comparaison", () => {
  it.each(facts)("dit dans chaque langue, avec sa source : %s", (_, fact) => {
    for (const locale of locales) expect(fact[locale]).toMatch(/\S/);
    expect(new URL(fact.source).protocol).toBe("https:");
  });

  it("cite le code des autres à une version précise : sans cela, la ligne citée bougerait", () => {
    const code = facts.map(([, { source }]) => source).filter((source) => /\/(?:blob|tree)\//.test(source) && !source.startsWith(`${sourceUrl}/`));
    expect(code.length).toBeGreaterThan(10);
    expect(code.filter((source) => !/\/(?:blob|tree)\/[0-9a-f]{40}(?:\/|$)/.test(source))).toEqual([]);
  });

  it("cite dans notre documentation des titres qui existent", () => {
    const start = `${sourceUrl}/blob/main/`;
    const cited = questions.map((id) => ours.answers[id].source).filter((source) => source.startsWith(start));
    expect(cited.length).toBeGreaterThan(0);
    for (const source of cited) {
      const [file = "", anchor = ""] = source.slice(start.length).split("#");
      const titles = [...readFileSync(new URL(`../../${file}`, import.meta.url), "utf8").matchAll(/^#+ (.+)$/gm)].map(([, title = ""]) => title.toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s/g, "-"));
      expect(titles, source).toContain(anchor);
    }
  });

  it.each(locales)("ne dit de nous que ce que font nos réglages (%s)", (locale) => {
    const format = createFormat(locale, regionalTag(locale, []));
    expect(ours.answers.free[locale]).toContain(format.size(limits.fileMaxBytes));
    expect(ours.answers.drop[locale]).toContain(format.duration(limits.receiveWindowSeconds));
    expect(ours.answers.lifetime[locale]).toBe(format.duration(Math.max(...ttl.optionsSeconds)));
  });

  it("garde sur l'accueil les questions où nous perdons", () => {
    expect(questions.filter((id) => QUESTIONS[id].home)).toEqual(expect.arrayContaining(["lifetime", "record"]));
  });

  it("tient dans le tableau (AnswerTable) : une ligne de cinq services sur l'accueil, deux sur la page", () => {
    const shown = SERVICES.filter(({ home }) => home);
    expect(shown[0]).toBe(ours);
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.length).toBeLessThanOrEqual(5);
    expect(SERVICES.length).toBeLessThanOrEqual(10);
  });

  it("ne cite personne deux fois", () => {
    const names = [...SERVICES, ...ELSEWHERE].map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(others.length).toBeGreaterThan(5);
  });

  it.each(locales)("écrit le jour de la lecture comme on le dit (%s)", (locale) => {
    const date = new Intl.DateTimeFormat(regionalTag(locale, []), { dateStyle: "long", timeZone: "UTC" }).format(new Date(CHECKED_ON.day));
    expect(CHECKED_ON[locale].replaceAll("\u00a0", " ")).toBe(date);
  });

  it.each(locales)("ne se vante pas, et ne parle pas d'argent (%s)", (locale) => {
    // « Le seul » serait faux : d'autres services, hors du tableau, font aussi ce que nous faisons.
    expect(everyText(locale).filter(([, text]) => /\b(?:le seul|les seuls|the only|meilleure?s?|best|better)\b|[€$£]/i.test(text))).toEqual([]);
  });

  it("n'a ni espace en trop, ni français resté dans l'anglais, ni coupure devant une ponctuation ou une unité", () => {
    for (const locale of locales) {
      const texts = everyText(locale);
      expect(texts.length).toBeGreaterThan(100);
      expect(untidy(texts)).toEqual([]);
      expect(texts.filter(([, text]) => /\d (?:[kmg][ob]\b|octets|caract|charact|minute|heure|hour|jour|day|mois|month|fois|time)/i.test(text))).toEqual([]);
    }
    expect(everyText("fr").filter(([, text]) => / [:;!?»]|« /.test(text))).toEqual([]);
    expect(stillFrench(everyText("en"))).toEqual([]);
  });
});
