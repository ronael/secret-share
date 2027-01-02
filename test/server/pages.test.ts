/**
 * Ce que montre un site installé chez quelqu'un : chez qui l'on est, et qui en répond. Le nom, l'adresse
 * et les promesses du site officiel n'y ont pas leur place : on croirait y être, ou s'y fier à tort.
 */
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { deployConfig, projectConfig } from "../../src/project/config/index";
import { HOSTED_WORDS, OFFICIAL_WORDS, TRUE_OF_OFFICIAL } from "./support/official";
import { launch, newData, send } from "./support/server";

const PAGES = ["/", "/fr", "/request", "/fr/demande", "/legal", "/fr/mentions-legales"];
const LEGAL = ["/legal", "/fr/mentions-legales"];
/** Ce que le site officiel publie d'autre : ses comparaisons, ses promesses, son plan, son contact, son image. */
const OFFICIAL_ONLY = ["/compare", "/fr/comparaison", "/trust", "/fr/confiance", "/password-by-email", "/fr/mot-de-passe-par-mail", "/sitemap.xml", "/.well-known/security.txt", "/og.png", "/og-fr.png"];

/** La seule trace du site officiel. Une copie du projet y met la sienne, ou `null` si son dépôt est privé. */
const SOURCE = String(projectConfig.sourceUrl);

/** Un nom et un éditeur qui casseraient une page où ils seraient recopiés tels quels. */
const AWKWARD = { SITE_NAME: "Coffre <b>&</b> </script>", SITE_OPERATOR: "L'Atelier <i>Dupont</i>", SITE_LEGAL_URL: "https://exemple.fr/mentions?a=1&b=2" };

async function pagesOf(env: Record<string, string>) {
  const { local } = await launch(newData(), env);
  const read = async (path: string) => {
    const { status, body, headers } = await send(local, path);
    return { status, html: body.toString("utf8"), headers };
  };
  return { read, all: await Promise.all([...PAGES, "/introuvable"].map(async (path) => ({ path, ...(await read(path)) }))) };
}

describe("pages d'un site installé chez quelqu'un", () => {
  it("portent son nom, écrit comme du texte, et jamais rien du site officiel que l'adresse du code source", async () => {
    const { all } = await pagesOf(AWKWARD);
    expect(all.map(({ status }) => status)).toEqual([...PAGES.map(() => 200), 404]);
    for (const { path, html } of all) {
      const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
      expect(title, path).toContain("Coffre &lt;b&gt;&amp;&lt;/b&gt; &lt;/script&gt;");
      expect(html, path).not.toMatch(/<[bi]>|<\/[bi]>/);
      expect(html.replaceAll(SOURCE, ""), path).not.toMatch(TRUE_OF_OFFICIAL);
      // Un moteur de recherche n'a rien à en garder, et aucun aperçu ne montre l'image d'un autre.
      expect(html, path).toContain('<meta name="robots" content="noindex, nofollow" />');
      expect(html, path).not.toMatch(/og:image|twitter:image/);
    }
  });

  it("s'y comparent par des mots que le site officiel dit encore : un autre ne garderait plus rien", async () => {
    const pages = ["index.html", "fr.html", "legal.html", "fr/mentions-legales.html"];
    const official = (await Promise.all(pages.map((page) => readFile(new URL(`../../dist/client/${page}`, import.meta.url), "utf8")))).join("\n");
    // Une copie du projet dit autre chose d'elle-même, selon ses réglages.
    const words = deployConfig.githubRepo === "ronael/secret-share" ? OFFICIAL_WORDS : HOSTED_WORDS;
    expect(words.filter((word) => !new RegExp(word, "i").test(official))).toEqual([]);
  });

  it("disent qui répond du site, où lui écrire, et que les auteurs du logiciel n'y ont pas accès", async () => {
    const { all } = await pagesOf(AWKWARD);
    for (const { path, html } of all) expect(html, path).toContain('href="mailto:contact@exemple.fr');
    const [en = "", fr = ""] = LEGAL.map((legal) => all.find(({ path }) => path === legal)?.html);
    for (const html of [en, fr]) {
      expect(html).toContain("L&#x27;Atelier &lt;i&gt;Dupont&lt;/i&gt;");
      expect(html).toContain('href="https://exemple.fr/mentions?a=1&amp;b=2"');
      expect(html.includes(`href="${SOURCE}"`)).toBe(projectConfig.sourceUrl !== null);
    }
    expect(fr).toContain("L&#x27;éditeur l&#x27;a installé et le fait tourner. Les auteurs du logiciel n&#x27;ont pas accès à ce site et n&#x27;en répondent pas.");
    expect(en).toContain("The publisher installed it and runs it. The software&#x27;s authors have no access to this site and are not responsible for it.");
  });

  it("donnent au script les mêmes réglages, et le script est le même partout", async () => {
    const settingsOf = (html: string) => JSON.parse(/<script type="application\/json" id="instance">([^<]*)<\/script>/.exec(html)?.[1] ?? "null") as unknown;
    const scriptOf = (html: string) => /<script type="module" src="([^"]+)" integrity="[^"]+"/.exec(html)?.[1];
    const [awkward, plain] = [await pagesOf(AWKWARD), await pagesOf({})];
    for (const { path, html } of awkward.all) {
      if (LEGAL.includes(path)) continue;
      expect(settingsOf(html), path).toMatchObject({ name: "Coffre <b>&</b> </script>", operator: "L'Atelier <i>Dupont</i>", domain: "secrets.exemple.fr", contact: "contact@exemple.fr", logo: "padlock", checked: false, host: null });
    }
    const scripts = new Set([...awkward.all, ...plain.all].map(({ html }) => scriptOf(html)).filter((script) => script !== undefined));
    expect(scripts.size).toBe(1);
    const { status, html } = await plain.read([...scripts][0] ?? "");
    expect(status).toBe(200);
    // Les textes des deux sortes de site y sont, mais ni le nom ni les adresses de l'officiel.
    expect(html).not.toMatch(/read once secret|readoncesecret|101 Townsend|buymeacoffee/i);
  });

  it("ne publient rien de ce que le site officiel dit de lui-même", async () => {
    const { read } = await pagesOf({});
    expect(await Promise.all(OFFICIAL_ONLY.map(async (path) => [path, (await read(path)).status]))).toEqual(OFFICIAL_ONLY.map((path) => [path, 404]));
  });
});
