/**
 * Les fichiers du tableau de bord : à part de ceux du site, que chacun peut reconstruire et
 * comparer à ce qui est servi. Ce test lit la dernière construction, comme served-headers.test.ts.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GITHUB_API } from "../../../src/dashboard/protocol";
import { dashboardConfig } from "../../../src/project/config";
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

  it("ont tous leur empreinte, que la mise en ligne compare à celle de la CI", () => {
    const manifest = JSON.parse(text("dashboard-manifest.json")) as Record<string, string>;
    const expected = builtFiles("dashboard").map((path) => [`/dashboard/${path}`, createHash("sha256").update(built(`dashboard/${path}`)).digest("hex")]);
    expect(expected.length).toBeGreaterThan(5);
    expect(manifest).toEqual(Object.fromEntries(expected));
  });

  it("laissent les données inventées hors de ce qui sera mis en ligne", () => {
    const board = builtFiles("dashboard");
    expect(board).toContain("index.html");
    expect(board.filter((path) => path.includes("example"))).toEqual([]);
  });

  it("donnent au tableau une page qu'aucun moteur ne garde, avec ses propres fichiers", () => {
    const page = text("dashboard/index.html");
    expect(page).toContain('<meta name="robots" content="noindex, nofollow" />');
    const files = [...page.matchAll(/(?:src|href)="\/([^"]+)"/g)].map(([, path = ""]) => path);
    expect(files.length).toBeGreaterThan(2);
    expect(builtFiles("dashboard")).toEqual(expect.arrayContaining(files));
  });
});
