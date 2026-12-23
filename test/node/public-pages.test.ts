/** Les pages publiques telles qu'elles sont servies : ce test lit la dernière construction, comme served-headers.test.ts. */
import { describe, expect, it } from "vitest";
import { pageFile } from "../../scripts/pages.mjs";
import { pageTitle, projectConfig, publicPages } from "../../src/project/config";
import { built } from "./support/built";

const { domain, pages, locales, fallbackLocale } = projectConfig;
const address = (path: string) => `https://${domain}${path}`;

/** Les adresses que la page donne pour une relation : la sienne (canonical), ou celle de chaque langue (alternate). */
function links(html: string, rel: string): [language: string, url: string][] {
  return [...html.matchAll(new RegExp(`<link rel="${rel}"(?: hreflang="([^"]+)")? href="(https:[^"]+)" />`, "g"))].map(([, language = "", url = ""]) => [language, url]);
}

describe.each(publicPages())("page $path", ({ name, locale, path, description }) => {
  const html = built(`client${pageFile(path)}`).toString("utf8");

  it("dit sa langue, son titre et ce qu'elle contient", () => {
    expect(html).toContain(`<html lang="${locale}">`);
    expect(html).toContain(`<title>${pageTitle(name, locale)}</title>`);
    expect(html).toContain(`<meta name="description" content="${description}" />`);
  });

  it("donne son adresse de référence, et celles des autres langues, dont celle qui suit le navigateur", () => {
    expect(links(html, "canonical")).toEqual([["", address(path)]]);
    // La même liste sur chaque page de la famille : un moteur ignore un renvoi qui n'est pas réciproque.
    expect(Object.fromEntries(links(html, "alternate"))).toEqual({
      ...Object.fromEntries(locales.map((each) => [each, address(pages[name][each].path)])),
      "x-default": address(pages[name][fallbackLocale].path),
    });
  });
});
