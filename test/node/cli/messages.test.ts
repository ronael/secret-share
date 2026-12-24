/** Les textes du terminal, dans les deux langues, et une aide qui n'oublie rien de ce que fait l'outil. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OPTIONS } from "../../../src/cli/arguments";
import { COMMANDS } from "../../../src/cli/commands/index";
import { EXIT } from "../../../src/cli/exit";
import { messagesIn } from "../../../src/cli/messages";
import { TTL_SECONDS } from "../../../src/cli/ttl";
import { createFormat } from "../../../src/client/i18n/format";
import { type Locale, regionalTag } from "../../../src/client/i18n/locale";
import { cliConfig, projectConfig } from "../../../src/project/config";
import { GONE_REASONS, REQUEST_GONE_REASONS } from "../../../src/shared/protocol";
import { stillFrench, strings, type Texts, untidy } from "../support/texts";

/** Les textes propres au terminal : ceux du site ont leur propre test (i18n.test.ts). */
function terminalTexts(locale: Locale): Texts {
  const texts = messagesIn(locale, createFormat(locale, regionalTag(locale, [])));
  return strings(called({ ...texts, site: null }), "terminal");
}

/** Remplace chaque texte à compléter par ce qu'il donne. */
function called(value: unknown): unknown {
  if (typeof value === "function") return (value as (...args: number[]) => string)(1, 2);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, called(item)]));
}

/** La notice du paquet, dans cette langue. */
const readme = (locale: Locale) => readFileSync(new URL(`../../../src/cli/README${locale === "fr" ? ".fr" : ""}.md`, import.meta.url), "utf8");

const help = (locale: Locale) => terminalTexts(locale).find(([path]) => path === "terminal.help")?.[1] ?? "";

describe("textes du terminal", () => {
  it("n'ont rien de vide, ni d'espace en trop, ni de français dans l'anglais", () => {
    for (const locale of projectConfig.locales) {
      const texts = terminalTexts(locale);
      expect(texts.length).toBeGreaterThan(40);
      // L'aide, elle, s'aligne en colonnes.
      expect(untidy(texts.filter(([path]) => path !== "terminal.help")), locale).toEqual([]);
    }
    expect(stillFrench(terminalTexts("en"))).toEqual([]);
  });

  it("gardent, en français, la ponctuation avec le mot qu'elle suit", () => {
    expect(terminalTexts("fr").filter(([, text]) => / [:;!?»]|« /.test(text))).toEqual([]);
  });
});

it("ne conseille jamais d'envoyer la sortie droit dans un fichier, que le terminal viderait avant de savoir si le lien s'ouvre", () => {
  for (const locale of projectConfig.locales) {
    const said = [...terminalTexts(locale).map(([, text]) => text), readme(locale)];
    expect(said.filter((text) => /(?:-o|--output) - *>(?!>)/.test(text)), locale).toEqual([]);
  }
});

describe.each(projectConfig.locales)("aide (%s)", (locale) => {
  it("tient dans un terminal de 80 colonnes", () => {
    // Avec le nom et l'adresse d'origine : plus longs, ceux d'une copie passent à la ligne, sans rien gêner.
    const original = help(locale).replace(projectConfig.name.display, "Read Once Secret").replaceAll(projectConfig.domain, "readoncesecret.com");
    expect(original.split("\n").filter((line) => line.length > 80)).toEqual([]);
  });

  it("donne chaque commande, chaque option, chaque durée, chaque variable et chaque réponse", () => {
    for (const command of COMMANDS.keys()) expect(help(locale)).toContain(`${cliConfig.command} ${command}`);
    for (const option of Object.keys(OPTIONS)) expect(help(locale)).toContain(` --${option}`);
    for (const told of [...TTL_SECONDS.keys(), ...Object.values(cliConfig.env)]) expect(help(locale)).toContain(told);
    // « unreceived » n'est dit qu'à qui a ouvert le secret, jamais à qui demande où il en est.
    const states = ["waiting", "answered", "unknown", ...GONE_REASONS.filter((reason) => reason !== "unreceived"), ...REQUEST_GONE_REASONS];
    for (const state of states) expect(help(locale)).toMatch(new RegExp(`\\b${state}\\b`));
  });

  it("donne chaque code de sortie, une seule fois, et le README du paquet aussi", () => {
    const [, codes = ""] = help(locale).split(/\n(?:Codes de sortie|Exit codes)\n/);
    const given = [...codes.matchAll(/(?:^| {2,})(\d+) {2}(?=\S)/gm)].map(([, code]) => Number(code));
    expect(given.toSorted((a, b) => a - b)).toEqual(Object.values(EXIT));
    expect([...readme(locale).matchAll(/^\| (\d+) \|/gm)].map(([, code]) => Number(code))).toEqual(Object.values(EXIT));
  });
});
