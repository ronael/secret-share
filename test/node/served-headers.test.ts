/**
 * Les fichiers que Cloudflare sert sans le Worker, sur le site et sur le tableau de bord, portent les
 * mêmes en-têtes que ceux qu'il sert lui-même : ce test lit les `_headers` de la dernière construction.
 */
import { describe, expect, it } from "vitest";
import { pageFile, UNKNOWN_PAGE_FILE } from "../../scripts/pages.mjs";
import { DASHBOARD_HEADERS } from "../../src/dashboard/headers";
import { projectConfig, publicPages } from "../../src/project/config";
import { assetCacheControl, HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS, securityHeaders } from "../../src/shared/security-headers";
import { built, builtFiles } from "./support/built";

/** Les règles du fichier, dans l'ordre : l'adresse, puis ses lignes d'en-têtes. */
function rules(build: string): Map<string, string[]> {
  const parsed = new Map<string, string[]>();
  for (const block of built(`${build}/_headers`).toString("utf8").trim().split(/\n\s*\n/)) {
    const [path = "", ...lines] = block.split("\n");
    expect(parsed.has(path), `règle en double : ${path}`).toBe(false);
    parsed.set(path, lines.map((line) => line.trim()));
  }
  return parsed;
}

describe.each([
  { build: "client", security: SECURITY_HEADERS, pages: publicPages().map(({ path }) => pageFile(path)) },
  { build: "dashboard", security: DASHBOARD_HEADERS, pages: ["/index.html"] },
])("en-têtes des fichiers de dist/$build servis sans le Worker", ({ build, security, pages }) => {
  it("pose tous les en-têtes de sécurité, HSTS compris, sur toutes les adresses", () => {
    const all = rules(build).get("/*") ?? [];
    for (const [name, value] of Object.entries({ ...security, ...HTTPS_ONLY_HEADERS })) expect(all).toContain(`${name}: ${value}`);
  });

  it("ne laisse garder aucune page, ni la réponse à une adresse inconnue, qui n'ont que la règle générale", () => {
    const parsed = rules(build);
    expect((parsed.get("/*") ?? []).filter((line) => line.includes("Cache-Control"))).toEqual(["! Cache-Control", `Cache-Control: ${PAGE_CACHE_CONTROL}`]);
    const files = builtFiles(build).map((path) => `/${path}`);
    // Sans page pour les adresses inconnues, Cloudflare appellerait le Worker à chacune d'elles.
    expect(files.filter((path) => path.endsWith(".html"))).toEqual([...pages, UNKNOWN_PAGE_FILE].toSorted());
    expect([...parsed.keys()].toSorted()).toEqual(["/*", ...files.filter((path) => path !== "/_headers" && !path.endsWith(".html"))].toSorted());
  });

  it("donne à chaque autre fichier construit sa durée de garde, en effaçant d'abord toute autre", () => {
    const files = [...rules(build)].filter(([path]) => path !== "/*");
    for (const [path, lines] of files) expect(lines, path).toEqual(["! Cache-Control", `Cache-Control: ${assetCacheControl(path)}`]);
    expect(files.some(([path]) => assetCacheControl(path).includes("immutable"))).toBe(true);
  });
});

describe("après une intrusion", () => {
  it("demande au navigateur d'effacer ce que le site y a laissé, si le réglage est allumé", () => {
    const { "Clear-Site-Data": cleaning, ...others } = securityHeaders(true);
    expect(cleaning).toBe('"cache", "storage"');
    expect(others).toEqual(securityHeaders(false));
    // Les autres tests comparent chaque réponse à cette liste : l'en-tête part donc partout.
    expect(SECURITY_HEADERS).toEqual(securityHeaders(projectConfig.clearSiteData));
  });
});

describe.skipIf(projectConfig.sourceUrl === null && projectConfig.contact.abuse === null)("security.txt", () => {
  const { domain, sourceUrl, contact } = projectConfig;

  it("dit où signaler une faille, comme SECURITY.md, à l'adresse que les chercheurs essaient d'abord", () => {
    const fields = built("client/.well-known/security.txt")
      .toString("utf8")
      .trim()
      .split("\n")
      .map((line) => line.split(": "));
    expect(Object.fromEntries(fields)).toEqual({
      Contact: sourceUrl === null ? `mailto:${contact.abuse}` : `${sourceUrl}/security/advisories/new`,
      Expires: contact.securityTxtExpires,
      "Preferred-Languages": "fr, en",
      Canonical: `https://${domain}/.well-known/security.txt`,
      ...(sourceUrl === null ? {} : { Policy: `${sourceUrl}/blob/main/SECURITY.md` }),
    });
    expect(rules("client").get("/.well-known/security.txt")).toEqual(["! Cache-Control", `Cache-Control: ${assetCacheControl("/.well-known/security.txt")}`]);
  });

  it("n'expire pas dans le mois qui vient : sinon, repoussez contact.securityTxtExpires", () => {
    const left = Date.parse(contact.securityTxtExpires) - Date.now();
    const day = 24 * 60 * 60 * 1000;
    expect(left).toBeGreaterThan(30 * day);
    // RFC 9116 : moins d'un an.
    expect(left).toBeLessThan(366 * day);
  });
});
