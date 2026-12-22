/**
 * Les fichiers que Cloudflare sert sans le Worker portent les mêmes en-têtes que ceux
 * qu'il sert lui-même : ce test lit le `_headers` de la dernière construction.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assetCacheControl, HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../../src/shared/security-headers";

function built(path: string): string {
  const url = new URL(`../../dist/${path}`, import.meta.url);
  if (!existsSync(url)) throw new Error(`dist/${path} manque : lancez d'abord « pnpm build » (« pnpm test » le fait).`);
  return readFileSync(url, "utf8");
}

/** Les règles du fichier, dans l'ordre : l'adresse, puis ses lignes d'en-têtes. */
function rules(): Map<string, string[]> {
  const parsed = new Map<string, string[]>();
  for (const block of built("client/_headers").trim().split(/\n\s*\n/)) {
    const [path = "", ...lines] = block.split("\n");
    expect(parsed.has(path), `règle en double : ${path}`).toBe(false);
    parsed.set(path, lines.map((line) => line.trim()));
  }
  return parsed;
}

describe("en-têtes des fichiers servis sans le Worker", () => {
  it("pose tous les en-têtes de sécurité, HSTS compris, sur toutes les adresses", () => {
    const all = rules().get("/*") ?? [];
    for (const [name, value] of Object.entries({ ...SECURITY_HEADERS, ...HTTPS_ONLY_HEADERS })) expect(all).toContain(`${name}: ${value}`);
    // Une durée posée ici se joindrait à celle de chaque fichier.
    expect(all.some((line) => line.startsWith("Cache-Control"))).toBe(false);
  });

  it("donne à chaque fichier construit sa durée de garde, en effaçant d'abord toute autre", () => {
    const parsed = rules();
    const manifest = JSON.parse(built("manifest.json")) as Record<string, string>;
    expect(Object.keys(manifest)).not.toContain("/_headers");
    expect(parsed.get("/")).toEqual(["! Cache-Control", `Cache-Control: ${PAGE_CACHE_CONTROL}`]);
    for (const path of Object.keys(manifest).filter((each) => each !== "/index.html")) {
      expect(parsed.get(path), path).toEqual(["! Cache-Control", `Cache-Control: ${assetCacheControl(path)}`]);
    }
    expect(Object.keys(manifest).some((path) => assetCacheControl(path).includes("immutable"))).toBe(true);
  });
});
