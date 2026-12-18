import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deployConfig, projectConfig } from "../../src/project/config";
import {
  FILE_CIPHERTEXT_MAX_BYTES,
  PART_BYTES,
  partCountFor,
  TEXT_CIPHERTEXT_MAX_BYTES,
} from "../../src/shared/layout";

/** Lit wrangler.jsonc en retirant les commentaires de ligne (aucune chaîne du fichier ne contient « // »). */
function readWranglerConfig(): Record<string, unknown> {
  const source = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");
  const withoutComments = source
    .split("\n")
    .map((line) => (line.trimStart().startsWith("//") ? "" : line))
    .join("\n");
  return JSON.parse(withoutComments) as Record<string, unknown>;
}

const MIB = 1024 * 1024;

describe("configuration", () => {
  it("garde le même domaine dans wrangler.jsonc et dans projectConfig", () => {
    const routes = readWranglerConfig().routes as { pattern: string; custom_domain: boolean }[];
    expect(routes).toEqual([{ pattern: projectConfig.domain, custom_domain: true }]);
  });

  it("garde les Durable Objects dans l'Union européenne et n'ouvre pas la création sans Access", () => {
    const vars = readWranglerConfig().vars as Record<string, string>;
    expect(vars.DO_JURISDICTION).toBe("eu");
    expect(vars).not.toHaveProperty("DEV_SKIP_ACCESS");
    const buckets = readWranglerConfig().r2_buckets as { jurisdiction?: string }[];
    expect(buckets.every((bucket) => bucket.jurisdiction === "eu")).toBe(true);
  });

  it("règle le compteur de créations comme projectConfig", () => {
    const limits = readWranglerConfig().ratelimits as { name: string; simple: { limit: number; period: number } }[];
    expect(limits.map(({ name, simple }) => ({ name, simple }))).toEqual([
      { name: "CREATION_LIMIT", simple: { limit: projectConfig.limits.creationsPerMinute, period: 60 } },
    ]);
  });

  it("n'ouvre ni l'adresse workers.dev ni les aperçus", () => {
    const config = readWranglerConfig();
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
    expect(config.name).toBe(projectConfig.id);
  });

  it("respecte les limites de R2 et du plan gratuit", () => {
    // R2 : morceaux d'au moins 5 Mio (sauf le dernier), 10 000 au plus.
    expect(PART_BYTES).toBeGreaterThanOrEqual(5 * MIB);
    expect(partCountFor(FILE_CIPHERTEXT_MAX_BYTES)).toBeLessThanOrEqual(10_000);
    // Plan gratuit : corps de requête de 100 Mo au plus.
    expect(PART_BYTES).toBeLessThan(100 * 1000 * 1000);
    // Un texte chiffré, encodé en base64url dans du JSON, tient dans la limite du corps JSON.
    expect(Math.ceil((TEXT_CIPHERTEXT_MAX_BYTES * 4) / 3) + 512).toBeLessThan(projectConfig.limits.jsonBodyMaxBytes);
  });

  it("épingle une clé de signature complète pour les déploiements", () => {
    // Une empreinte complète (40 caractères), jamais un identifiant court qu'on peut contrefaire.
    expect(deployConfig.signingKeyFingerprint).toMatch(/^[0-9A-F]{40}$/);
    expect(deployConfig.keychainService).not.toBe("");
  });

  it("propose la durée par défaut parmi les choix", () => {
    expect(projectConfig.ttl.optionsSeconds).toContain(projectConfig.ttl.defaultSeconds);
  });
});
