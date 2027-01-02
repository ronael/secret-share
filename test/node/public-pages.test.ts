/**
 * Les pages publiques telles que les lit un robot, un navigateur texte, ou qui a coupé JavaScript :
 * ce test lit la dernière construction, comme served-headers.test.ts.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { commitOf } from "../../scripts/commit.mjs";
import { pageFile, UNKNOWN_PAGE_FILE } from "../../scripts/pages.mjs";
import { plainMessages } from "../../src/client/app/plain-messages";
import { askMessages } from "../../src/client/features/ask/messages";
import { compareMessages } from "../../src/client/features/compare/messages";
import { landingMessages } from "../../src/client/features/landing/messages";
import { legalMessages } from "../../src/client/features/legal/messages";
import { guidesMessages } from "../../src/client/features/guides/messages";
import { createFormat } from "../../src/client/i18n/format";
import { type Locale, regionalTag } from "../../src/client/i18n/locale";
import { CHECKED_ON, ELSEWHERE as OTHER_SERVICES, QUESTIONS, type QuestionId, SERVICES, UNREAD } from "../../src/project/comparison";
import { isPublished, pageTitle, projectConfig, publicPages } from "../../src/project/config";
import { built, builtFiles } from "./support/built";
import { strings, type Texts } from "./support/texts";

const { domain, name: service, pages, locales, fallbackLocale, preview, creation, sourceUrl, supportUrl, contact, evidence } = projectConfig;
const address = (path: string) => `https://${domain}${path}`;
const formatFor = (locale: Locale) => createFormat(locale, regionalTag(locale, []));

/** Le HTML d'une page, ses caractères échappés rendus à eux-mêmes. */
function read(path: string): string {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
  return built(`client${pageFile(path)}`)
    .toString("utf8")
    .replace(/&(amp|lt|gt|quot|#x27);/g, (_, code: string) => entities[code] ?? "");
}

/** Les adresses que la page donne pour une relation : la sienne (canonical), ou celle de chaque langue (alternate). */
function links(html: string, rel: string): [language: string, url: string][] {
  return [...html.matchAll(new RegExp(`<link rel="${rel}"(?: hreflang="([^"]+)")? href="(https:[^"]+)" />`, "g"))].map(([, language = "", url = ""]) => [language, url]);
}

describe.each(publicPages())("page $path, sans script", ({ name, locale, path, description }) => {
  const html = read(path);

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

  it("met son texte dans de vrais éléments, sous un seul titre", () => {
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    expect(main.match(/<h1\b/g)).toHaveLength(1);
    expect(main.match(/<h2\b/g)?.length).toBeGreaterThan(1);
    expect(main.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").match(/<(?:p|li|dd|td)\b/g)?.length).toBeGreaterThan(5);
  });

  it("n'a en ligne ni style, ni script, ni réaction à un clic : la CSP les bloquerait", () => {
    expect(html).not.toMatch(/<style\b|<[^>]*\s(?:style|on\w+)=/i);
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)].map(([, attributes = ""]) => attributes.trim());
    const program = scripts.filter((attributes) => attributes !== 'type="application/ld+json"');
    const ours = expect.stringMatching(/^type="module" src="\/assets\/app-[0-9a-f]{16}\.js" integrity="[^"]+"$/);
    // Une page de texte n'a pas de script du tout.
    expect(program).toEqual(name === "home" || name === "request" ? [ours] : []);
  });

  it("propose d'offrir un café une seule fois, dans un nouvel onglet, et jamais là où l'on demande un secret", () => {
    const offers = [...html.matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)]
      .map(([, attributes = "", inside = ""]) => ({ attributes, text: inside.split(/<[^>]+>/).join("") }))
      .filter(({ attributes }) => attributes.includes(`href="${supportUrl}"`));
    const offer = { attributes: expect.stringContaining('target="_blank" rel="noopener noreferrer"'), text: { fr: "Offrir un café", en: "Buy me a coffee" }[locale] };
    expect(offers).toEqual(supportUrl === null || name === "request" ? [] : [offer]);
  });
});

/** Ce que l'accueil ne dit qu'avec son script : les essais, les scènes animées, et ce qui accompagne le formulaire. */
const NEEDS_SCRIPT = ["demo", "scene", "closing", "hero.learnMore", "hero.receive", "proof.label", "proof.placeholder", "proof.examples", "proof.code", "proof.message", "proof.page", "received.trial", "ask.sample", "files.rounded"];
/** Ce qui dépend de qui peut créer un secret, de ce que cette instance publie, de son dépôt et de ses contrôles, de sa page de soutien, de son adresse de signalement, ou d'un commit connu. */
const ELSEWHERE = [
  ...(creation === "private" ? ["ask", "footer.create", "footer.request", "hero.facts.account", "sentPassword.create", "trust.create"] : ["footer.createPrivate", "openSource.private", "hero.facts.source"]),
  ...(isPublished("compare") ? [] : ["compare", "footer.compare"]),
  ...(isPublished("trust") ? [] : ["server.trust", "footer.sentPassword", "footer.trust"]),
  ...(isPublished("compare") || isPublished("trust") ? [] : ["footer.groups.reading"]),
  ...(sourceUrl === null ? ["hero.viewSource", "footer.source", "legal.software.source", "trust.own.code"] : []),
  ...(evidence.repository === null ? ["proof.once", "proof.daily", "openSource", "footer.security"] : []),
  ...(supportUrl === null ? ["footer.support", "trust.own.keeper.support"] : []),
  ...(contact.abuse === null ? ["footer.abuse", "legal.publisher.contact", "legal.report", "legal.data.rights", "compare.correction"] : []),
  ...(sourceUrl === null || commitOf(fileURLToPath(new URL("../..", import.meta.url))) === null ? ["footer.checked", "footer.version"] : []),
];
/** Un lien ou une date posés au milieu d'une phrase la coupent en morceaux. */
const pieces = (texts: Texts): Texts => texts.flatMap(([path, text]) => text.split(/\{\w+\}/).map((part) => [path, part] as const));
const skipped = (path: string) => [...NEEDS_SCRIPT, ...ELSEWHERE].some((part) => new RegExp(`^${part.replace(".", "\\.")}(?:[.[]|$)`).test(path));

describe("texte des pages sans script", () => {
  it.each(locales)("dit tout ce que dit l'accueil, dans les mêmes mots (%s)", (locale) => {
    const html = read(pages.home[locale].path);
    const landing = landingMessages[locale](formatFor(locale));
    const texts = [...Object.entries(landing).flatMap(([part, value]) => strings(value, part)), ["files.chunks", landing.files.chunks(40)] as const];
    expect(texts.length).toBeGreaterThan(60);
    expect(pieces(texts).filter(([path, text]) => !skipped(path) && !html.includes(text))).toEqual([]);
  });

  it.each(publicPages().filter(({ name }) => name === "legal" || name === "compare"))("dit tout le texte de la page ($path)", ({ name, locale, path }) => {
    const dictionary = name === "legal" ? legalMessages : compareMessages;
    const texts = pieces(strings(dictionary[locale](formatFor(locale)), name));
    expect(texts.length).toBeGreaterThan(10);
    expect(texts.filter(([part, text]) => !skipped(part) && !read(path).includes(text))).toEqual([]);
  });

  it.each(publicPages().filter(({ name }) => name === "request"))("dit comment se passe une demande ($path)", ({ locale, path }) => {
    const { lead, soft, steps, note } = askMessages[locale](formatFor(locale)).start;
    const texts = [lead, soft, note, ...strings(steps, "steps").map(([, text]) => text)];
    expect(texts.length).toBeGreaterThan(8);
    expect(texts.filter((text) => !read(path).includes(text))).toEqual([]);
  });

  it.each((["sentPassword", "trust"] as const).filter(isPublished).flatMap((name) => locales.map((locale) => ({ name, locale, path: pages[name][locale].path }))))(
    "dit tout le texte de la page, liens et sources compris ($path)",
    ({ name, locale, path }) => {
      const { create, [name]: own } = guidesMessages[locale](formatFor(locale));
      // Sans le pied de page, dont un lien porte les mots du bouton.
      const [article = ""] = /<article[\s\S]*<\/article>/.exec(read(path)) ?? [];
      // Le renvoi à la comparaison ne se lit que si elle est publiée.
      const texts = pieces(strings({ create, own }, name).filter(([part]) => isPublished("compare") || !part.includes("address.compare")));
      expect(texts.length).toBeGreaterThan(20);
      expect(texts.filter(([part, text]) => !skipped(part) && !article.includes(text))).toEqual([]);
    },
  );

  it.each(publicPages())("se lit aussi sans mise en page : ni mots collés, ni panne annoncée ($path)", ({ path }) => {
    const html = read(path);
    expect(html).not.toMatch(/<\/(?:a|span)><(?:a|span)\b/);
    const text = html.replace(/<[^>]*>/g, " ");
    for (const { late } of Object.values(plainMessages)) expect(text).not.toContain(late.title);
  });

  it("fait entrer dans le dossier que crée le clone, quel que soit le nom du dépôt", () => {
    const text = read(pages.home[fallbackLocale].path).replaceAll("</p>", "\n").split(/<[^>]*>/).join("");
    const [, source, folder] = /git clone (\S+) && cd (\S+)/.exec(text) ?? [];
    expect(source ?? null).toBe(evidence.repository);
    expect(folder).toBe(source?.split("/").at(-1));
  });

  it.each(publicPages().filter(({ name }) => name === "home" || name === "request"))("explique que la page a besoin de JavaScript, dans chaque langue à une adresse ouverte à toutes ($path)", ({ locale: own, path: here }) => {
    const notice = (path: string) => [...read(path).matchAll(/<noscript>[\s\S]*?<\/noscript>/g)].join("");
    const speaks = (path: string) => locales.filter((locale) => new RegExp(`<div lang="${locale}"[^>]*><h2`).test(notice(path)));
    expect(speaks(here)).toEqual(own === fallbackLocale ? [...locales] : [own]);
  });
});

describe("adresse inconnue", () => {
  it("reçoit une copie de l'accueil, que ni une page, ni le plan du site, ni robots.txt ne citent", () => {
    expect(built(`client${UNKNOWN_PAGE_FILE}`).equals(built(`client${pageFile("/")}`))).toBe(true);
    const readable = builtFiles("client").filter((file) => /\.(?:html|xml|txt)$/.test(file));
    expect(readable.length).toBeGreaterThan(publicPages().length);
    expect(readable.filter((file) => /\/404\b/.test(built(`client/${file}`).toString("utf8")))).toEqual([]);
  });
});

/** Un tableau de la page, ligne par ligne : ce que dit chaque case, et l'adresse où elle mène. */
function table(path: string): { text: string; source: string | undefined }[][] {
  const html = read(path);
  const rows = html.slice(html.indexOf("<table"), html.indexOf("</table>")).matchAll(/<tr\b[\s\S]*?<\/tr>/g);
  return [...rows].map(([row]) =>
    [...row.matchAll(/<(td|th)\b[\s\S]*?<\/\1>/g)].map(([cell]) => ({
      text: cell.replace(/<[^>]*>/g, " ").replace(/ +/g, " ").trim(),
      source: /<a href="([^"]+)" target="_blank"/.exec(cell)?.[1],
    })),
  );
}

describe.runIf(isPublished("compare"))("comparaison avec les autres services, sans script", () => {
  const questions = Object.keys(QUESTIONS) as QuestionId[];
  /** Un trait d'union collé à ce qui le suit : sinon « existe-t-il » se coupe en deux au bord de sa colonne. */
  const unbroken = (question: string) => question.replaceAll("-", "-\u2060");

  it.each(locales)("donne toutes les réponses, chacune sous son service et avec sa source (%s)", (locale) => {
    const { corner, kind } = compareMessages[locale](formatFor(locale)).table;
    expect(table(pages.compare[locale].path)).toEqual([
      [corner, ...SERVICES.map(({ name }) => name)].map((text) => ({ text, source: undefined })),
      [{ text: kind, source: undefined }, ...SERVICES.map(({ name, url, kind: own }) => ({ text: `${name} ${own[locale]}`, source: url }))],
      ...questions.map((id) => [
        { text: unbroken(QUESTIONS[id][locale]), source: undefined },
        ...SERVICES.map(({ name, answers }) => ({ text: `${name} ${answers[id][locale]}`, source: answers[id].source })),
      ]),
    ]);
  });

  it.each(locales.flatMap((locale) => (["compare", "home"] as const).map((name) => ({ locale, path: pages[name][locale].path }))))("date la lecture dans la légende du tableau ($path)", ({ locale, path }) => {
    expect(/<caption\b[\s\S]*?<\/caption>/.exec(read(path))?.[0]).toContain(`<time dateTime="${CHECKED_ON.day}">${CHECKED_ON[locale]}</time>`);
  });

  it.each(locales)("cite sous le tableau les services qu'il ne détaille pas, avec leurs sources (%s)", (locale) => {
    const sources = [...read(pages.compare[locale].path).matchAll(/<a href="([^"]+)" target="_blank"[^>]*>([^<]+)<\/a>/g)].map(([, url, text]) => [text, url]);
    expect(sources).toEqual(expect.arrayContaining(OTHER_SERVICES.flatMap(({ name, url, facts }) => [[name, url], ...facts.map((fact) => [fact[locale], fact.source])])));
    const unread = OTHER_SERVICES.filter(({ facts }) => facts.length === 0);
    expect(read(pages.compare[locale].path).split(UNREAD[locale])).toHaveLength(unread.length + 1);
  });

  it.each(locales)("montre sur l'accueil les mêmes réponses, en moins, et le chemin vers toutes les autres (%s)", (locale) => {
    const shown = SERVICES.filter(({ home }) => home);
    const path = pages.home[locale].path;
    expect(table(path).map((row) => row.map(({ text }) => text))).toEqual([
      [compareMessages[locale](formatFor(locale)).table.corner, ...shown.map(({ name }) => name)],
      ...questions
        .filter((id) => QUESTIONS[id].home)
        .map((id) => [unbroken((QUESTIONS[id].short ?? QUESTIONS[id])[locale]), ...shown.map(({ name, answers }) => `${name} ${(answers[id].short ?? answers[id])[locale]}`)]),
    ]);
    // Le pied de page mène aussi à la comparaison : c'est le bouton de cette section qu'on cherche.
    const [section = ""] = /<section aria-labelledby="comparer-titre"[\s\S]*?<\/section>/.exec(read(path)) ?? [];
    expect(section).toMatch(new RegExp(`<a [^>]*href="${pages.compare[locale].path}"`));
    expect(section).toContain(formatFor(locale).list(OTHER_SERVICES.map(({ name }) => name)));
  });
});

describe("ce que lisent les moteurs de recherche", () => {
  const text = (path: string) => built(`client/${path}`).toString("utf8");

  it("leur donne le plan des pages publiques, avec leurs langues, dès qu'ils peuvent les garder", () => {
    expect(builtFiles("client").includes("sitemap.xml")).toBe(preview.indexed);
    expect(text("robots.txt").includes(`\nSitemap: ${address("/sitemap.xml")}\n`)).toBe(preview.indexed);
    if (!preview.indexed) return;
    const entries = [...text("sitemap.xml").matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, entry = ""]) => entry);
    expect(entries.map((entry) => /<loc>([^<]+)<\/loc>/.exec(entry)?.[1])).toEqual(publicPages().map(({ path }) => address(path)));
    for (const [index, { path }] of publicPages().entries()) {
      const languages = [...(entries[index] ?? "").matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map(([, language = "", url = ""]) => [language, url]);
      expect(languages, path).toEqual(links(read(path), "alternate"));
    }
  });

  it("leur dit sur l'accueil seulement le nom du site, ses langues, sa gratuité et son code", () => {
    for (const { name, path } of publicPages()) {
      const blocks = [...text(pageFile(path).slice(1)).matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].map(([, json = ""]) => json);
      expect(blocks, path).toHaveLength(name === "home" && preview.indexed ? 1 : 0);
      for (const block of blocks) {
        const { "@graph": facts } = JSON.parse(block) as { "@graph": Record<string, unknown>[] };
        expect(facts[0]).toEqual({ "@type": "WebSite", name: service.display, url: address("/"), inLanguage: [...locales], isAccessibleForFree: creation === "public" });
        expect(facts.slice(1).map((fact) => fact.codeRepository)).toEqual(projectConfig.sourceUrl === null ? [] : [projectConfig.sourceUrl]);
      }
    }
  });
});
