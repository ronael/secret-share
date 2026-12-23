/**
 * Ce que voit une messagerie, un réseau ou un moteur de recherche quand il lit la page :
 * ce test lit la dernière construction, comme served-headers.test.ts.
 */
import { describe, expect, it } from "vitest";
import { projectConfig } from "../../src/project/config";
import { apiPaths } from "../../src/shared/protocol";
import { built } from "./support/built";

/** Les balises meta de la page, par nom ou propriété. */
function metas(): Map<string, string> {
  const page = built("client/index.html").toString("utf8");
  return new Map([...page.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)" \/>/g)].map(([, key = "", value = ""]) => [key, value]));
}

describe("aperçu du lien", () => {
  const { name, domain, fallbackLocale, pages, preview } = projectConfig;
  // Un lien de secret s'ouvre à l'adresse de l'accueil : son aperçu est donc celui-ci.
  const { description } = pages.home[fallbackLocale];

  it("présente le service dans une seule langue, avec son image", () => {
    const found = metas();
    expect(found.get("description")).toBe(description);
    expect(Object.fromEntries([...found].filter(([key]) => key.startsWith("og:") || key.startsWith("twitter:")))).toEqual({
      "og:type": "website",
      "og:site_name": name.display,
      "og:title": name.display,
      "og:description": description,
      "og:url": `https://${domain}/`,
      "og:image": `https://${domain}${preview.image}`,
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:alt": `${name.display}. ${preview.headline[fallbackLocale].join(" ")}`,
      "twitter:card": "summary_large_image",
    });
  });

  it("sert une image de 1200 × 630, assez légère pour les messageries", () => {
    const image = built(`client${preview.image}`);
    expect(image.subarray(1, 4).toString("latin1")).toBe("PNG");
    // En-tête IHDR : largeur puis hauteur, sur quatre octets chacune.
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630]);
    // WhatsApp, en particulier, laisse de côté les images trop lourdes (vers 300 ko).
    expect(image.length).toBeLessThan(300_000);
  });

  it("demande aux moteurs de ne pas garder la page tant que le service n'est pas lancé", () => {
    expect(metas().get("robots")).toBe(preview.indexed ? undefined : "noindex, nofollow");
  });

  it("laisse les robots lire la page, sans quoi ils ne verraient ni cette consigne ni l'aperçu", () => {
    const rules = built("client/robots.txt").toString("utf8").trim().split("\n");
    expect(rules[0]).toBe("User-agent: *");
    const closed = rules.filter((line) => line.startsWith("Disallow:")).map((line) => line.slice("Disallow:".length).trim());
    expect(closed).not.toContain("/");
    // L'API seule leur est fermée.
    for (const path of Object.values(apiPaths)) {
      const sample = typeof path === "function" ? path(1) : path;
      expect(closed.some((prefix) => sample.startsWith(prefix)), sample).toBe(true);
    }
  });
});
