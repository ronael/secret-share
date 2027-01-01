/**
 * Ce que voit une messagerie, un réseau ou un moteur de recherche quand il lit la page :
 * ce test lit la dernière construction, comme served-headers.test.ts.
 */
import { describe, expect, it } from "vitest";
import { pageFile } from "../../scripts/pages.mjs";
import { projectConfig, publicPages } from "../../src/project/config";
import { apiPaths } from "../../src/shared/protocol";
import { built } from "./support/built";

/** Les balises meta d'une page, par nom ou propriété. */
function metas(path: string = projectConfig.paths.open): Map<string, string> {
  const page = built(`client${pageFile(path)}`).toString("utf8");
  return new Map([...page.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)" \/>/g)].map(([, key = "", value = ""]) => [key, value]));
}

describe("aperçu du lien", () => {
  const { name, domain, preview } = projectConfig;

  // Un lien de secret s'ouvre à la racine : son aperçu est celui de l'accueil à cette adresse.
  it.each(publicPages())("présente $path dans une seule langue, avec son titre et son image", ({ name: page, path, locale, title, description }) => {
    const found = metas(path);
    expect(found.get("description")).toBe(description);
    expect(Object.fromEntries([...found].filter(([key]) => key.startsWith("og:") || key.startsWith("twitter:")))).toEqual({
      "og:type": "website",
      "og:site_name": name.display,
      // L'accueil, c'est aussi l'aperçu d'un secret : le nom du service, et rien d'autre.
      "og:title": page === "home" ? name.display : title,
      "og:description": description,
      "og:url": `https://${domain}${path}`,
      ...(preview.image === null
        ? { "twitter:card": "summary" }
        : {
            "og:image": `https://${domain}${preview.image[locale]}`,
            "og:image:width": "1200",
            "og:image:height": "630",
            "og:image:alt": `${name.display}. ${preview.headline[locale].join(" ")}`,
            "twitter:card": "summary_large_image",
          }),
    });
  });

  it.each(Object.values(preview.image ?? {}))("sert %s en 1200 × 630, assez légère pour les messageries", (path) => {
    const image = built(`client${path}`);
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
