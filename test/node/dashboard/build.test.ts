/**
 * Les fichiers du tableau de bord : à part de ceux du site, que chacun peut reconstruire et
 * comparer à ce qui est servi. Ce test lit la dernière construction, comme served-headers.test.ts.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GITHUB_API } from "../../../src/dashboard/protocol";
import { dashboardConfig, projectConfig } from "../../../src/project/config";
import { built, builtFiles } from "../support/built";

const text = (path: string) => built(path).toString("utf8");

describe("fichiers construits", () => {
  it("ne mettent rien du tableau de bord dans le site, ni dans sa liste d'empreintes", () => {
    const site = builtFiles("client");
    const manifest = Object.keys(JSON.parse(text("manifest.json")) as Record<string, string>);
    expect(manifest.toSorted()).toEqual(site.filter((path) => path !== "_headers").map((path) => `/${path}`));
    for (const path of site.filter((each) => /\.(js|html|css)$/.test(each))) {
      expect(text(`client/${path}`), path).not.toContain(GITHUB_API);
      expect(text(`client/${path}`), path).not.toContain(dashboardConfig.domain);
    }
  });

  it("ont tous leur empreinte, en-têtes compris, dans la liste que la mise en ligne recompte", () => {
    const list = JSON.parse(text("deployment.json")) as Record<string, string>;
    const files = ["client", "dashboard", "server"].flatMap((folder) => builtFiles(folder).map((path) => `${folder}/${path}`));
    expect(files).toEqual(expect.arrayContaining(["client/_headers", "client/index.html", "dashboard/index.html", "server/main.mjs", "server/site/robots.txt"]));
    // Une copie sans dépôt public ni contact n'a pas où faire signaler une faille.
    const { sourceUrl, contact } = projectConfig;
    expect(files.includes("client/.well-known/security.txt")).toBe(sourceUrl !== null || contact.abuse !== null);
    expect(list).toEqual(Object.fromEntries(files.map((path) => [path, createHash("sha256").update(built(path)).digest("hex")])));
  });

  it("laissent les données inventées hors de ce qui sera mis en ligne", () => {
    const board = builtFiles("dashboard");
    expect(board).toContain("index.html");
    expect(board.filter((path) => path.includes("example"))).toEqual([]);
  });

  it.each(["index.html", "404.html"])("n'ont dans %s que les propres fichiers du tableau, et rien qu'un moteur garde", (name) => {
    const page = text(`dashboard/${name}`);
    expect(page).toContain('<meta name="robots" content="noindex, nofollow" />');
    const files = [...page.matchAll(/(?:src|href)="\/([^"]+)"/g)].map(([, path = ""]) => path);
    expect(files.length).toBeGreaterThan(2);
    expect(builtFiles("dashboard")).toEqual(expect.arrayContaining(files));
  });
});
