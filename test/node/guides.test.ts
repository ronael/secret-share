/** Ce que les pages à lire disent d'un service vient de ses pages officielles : chaque ligne garde les siennes. */
import { describe, expect, it } from "vitest";
import { guidesMessages } from "../../src/client/features/guides/messages";
import { createFormat } from "../../src/client/i18n/format";
import { type Locale, regionalTag } from "../../src/client/i18n/locale";
import { projectConfig } from "../../src/project/config";

const rows = (locale: Locale) => guidesMessages[locale](createFormat(locale, regionalTag(locale, []))).sentPassword.table.rows;

describe("tableau de ce que devient un message", () => {
  it.each(projectConfig.locales)("cite pour chaque ligne une source, et le jour où elle a été lue (%s)", (locale) => {
    for (const { channel, sources, read } of rows(locale)) {
      expect(new Set(sources.map(({ href }) => new URL(href).protocol)), channel).toEqual(new Set(["https:"]));
      expect(read, channel).toMatch(/\d{1,2}(?:\u00a0\S+|,) 20\d\d$/);
    }
  });

  it("dit la même chose dans chaque langue : les mêmes lignes, d'après les mêmes sites", () => {
    const outline = (locale: Locale) => rows(locale).map(({ channel, sources, read }) => ({ channel, sites: sources.map(({ href }) => new URL(href).hostname), year: read.slice(-4) }));
    for (const locale of projectConfig.locales) expect(outline(locale)).toEqual(outline(projectConfig.fallbackLocale));
  });
});
