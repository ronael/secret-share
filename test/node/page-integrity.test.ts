/**
 * Chaque page donne l'empreinte entière de son script et de sa feuille de style : le navigateur
 * refuse tout autre contenu, même gardé en cache sous ce nom. Ce test lit la dernière construction,
 * comme served-headers.test.ts ; scripts/e2e.mjs essaie un script modifié dans Chrome.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pageFile } from "../../scripts/pages.mjs";
import { publicPages } from "../../src/project/config";
import { built } from "./support/built";

const PAGES = [...publicPages().map(({ path }) => ["client", pageFile(path)] as const), ["dashboard", "/index.html"] as const];

describe("empreinte des fichiers que charge une page", () => {
  it.each(PAGES)("est celle du fichier construit (%s%s)", (site, page) => {
    const html = built(`${site}${page}`).toString("utf8");
    const files = [...html.matchAll(/<(?:link rel="stylesheet" href|script type="module" src)="([^"]+)"([^>]*?)\s*\/?>/g)].map(([, path = "", rest = ""]) => ({ path, rest }));
    expect(files.map(({ path }) => path.split(".").at(-1))).toEqual(["css", "js"]);
    for (const { path, rest } of files) {
      const hash = createHash("sha256").update(built(`${site}${path}`)).digest("base64");
      expect(rest, path).toBe(` integrity="sha256-${hash}"`);
    }
  });
});
