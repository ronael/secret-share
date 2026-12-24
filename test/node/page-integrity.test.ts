/**
 * Chaque page donne l'empreinte entière de son script et de sa feuille de style : le navigateur
 * refuse tout autre contenu, même gardé en cache sous ce nom. Ce test lit la dernière construction,
 * comme served-headers.test.ts ; scripts/e2e.mjs essaie un script modifié dans Chrome.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pageFile } from "../../scripts/pages.mjs";
import { publicPages } from "../../src/project/config";
import { assetCacheControl } from "../../src/shared/security-headers";
import { built } from "./support/built";

const PAGES = [
  // Une page de texte ne charge que sa feuille de style.
  ...publicPages().map(({ name, path }) => ["client", pageFile(path), name === "home" || name === "request" ? ["css", "js"] : ["css"]] as const),
  ["dashboard", "/index.html", ["css", "js"]] as const,
];

describe("empreinte des fichiers que charge une page", () => {
  it.each(PAGES)("est celle du fichier construit (%s%s)", (site, page, loaded) => {
    const html = built(`${site}${page}`).toString("utf8");
    const files = [...html.matchAll(/<(?:link rel="stylesheet" href|script type="module" src)="([^"]+)"([^>]*?)\s*\/?>/g)].map(([, path = "", rest = ""]) => ({ path, rest }));
    expect(files.map(({ path }) => path.split(".").at(-1))).toEqual(loaded);
    for (const { path, rest } of files) {
      const hash = createHash("sha256").update(built(`${site}${path}`)).digest("base64");
      expect(rest, path).toBe(` integrity="sha256-${hash}"`);
    }
  });
});

describe("polices d'une page", () => {
  const fonts = (text: string) => [...text.matchAll(/\/assets\/fonts\/[^"')]+/g)].map(([path]) => path);

  /** Redemandée à chaque visite, une police laisse d'abord voir celle de secours, et Safari 27 peut ne jamais finir de charger la page. */
  it.each(PAGES)("sont gardées sans plus être redemandées, sous un nom qui suit leur contenu (%s%s)", (site, page) => {
    const html = built(`${site}${page}`).toString("utf8");
    const [, style = ""] = /<link rel="stylesheet" href="([^"]+)"/.exec(html) ?? [];
    const used = fonts(built(`${site}${style}`).toString("utf8"));
    expect(used).toHaveLength(2);
    // Demandée d'avance sous un autre nom, une police serait téléchargée deux fois.
    expect(used).toEqual(expect.arrayContaining(fonts(html)));
    for (const path of used) {
      const hash = createHash("sha256").update(built(`${site}${path}`)).digest("hex");
      expect(path).toContain(`-${hash.slice(0, 16)}.`);
      expect(assetCacheControl(path)).toContain("immutable");
    }
  });
});
