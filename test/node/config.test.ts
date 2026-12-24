import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NETWORK_PROBE_PATH } from "../../src/client/core/http";
import { SEND_ATTEMPTS } from "../../src/client/features/create/adapters/http-uploader";
import { dashboardConfig, deployConfig, projectConfig } from "../../src/project/config";
import { apiPaths } from "../../src/shared/protocol";
import {
  FILE_CIPHERTEXT_MAX_BYTES,
  PART_BYTES,
  partCountFor,
  TEXT_CIPHERTEXT_BYTES,
} from "../../src/shared/layout";
import { receiveWindowSeconds } from "../../src/shared/receive-window";

/** Lit une configuration de wrangler en retirant les commentaires de ligne (aucune chaîne n'y contient « // »). */
function readWranglerConfig(file = "wrangler.jsonc"): Record<string, unknown> {
  const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const withoutComments = source
    .split("\n")
    .map((line) => (line.trimStart().startsWith("//") ? "" : line))
    .join("\n");
  return JSON.parse(withoutComments) as Record<string, unknown>;
}

/** Un workflow de GitHub, tel qu'il est écrit. */
function readWorkflow(file: string): string {
  return readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), "utf8");
}

const MIB = 1024 * 1024;

describe("configuration", () => {
  it("garde le même domaine dans wrangler.jsonc et dans projectConfig", () => {
    const routes = readWranglerConfig().routes as { pattern: string; custom_domain: boolean }[];
    expect(routes).toEqual([{ pattern: projectConfig.domain, custom_domain: true }]);
  });

  it("ne renvoie depuis l'accueil qu'à des preuves qui existent", () => {
    const { singleReadTest, dailyCheck } = projectConfig.evidence;
    expect(existsSync(new URL(`../../${singleReadTest}`, import.meta.url))).toBe(true);
    const workflow = readFileSync(new URL(`../../.github/workflows/${dailyCheck}`, import.meta.url), "utf8");
    expect(workflow).toMatch(/schedule:\s+- cron:/);
    expect(workflow).toContain("pnpm live-check");
  });

  it("n'appelle le Worker que pour l'API et la page de création", () => {
    const assets = readWranglerConfig().assets as { run_worker_first: string[] };
    expect(assets.run_worker_first).toEqual(["/api/*", projectConfig.paths.create]);
    for (const path of Object.values(apiPaths)) {
      const example = typeof path === "function" ? path(1) : path;
      expect(example.startsWith("/api/"), example).toBe(true);
    }
    // Pendant une coupure, la page sonde le réseau avec un fichier servi sans le Worker : gratuit.
    expect(existsSync(new URL(`../../public${NETWORK_PROBE_PATH}`, import.meta.url))).toBe(true);
    const probe: string = NETWORK_PROBE_PATH;
    const viaWorker = (pattern: string) => (pattern.endsWith("*") ? probe.startsWith(pattern.slice(0, -1)) : probe === pattern);
    expect(assets.run_worker_first.some(viaWorker)).toBe(false);
  });

  it("laisse un quart d'heure pour recevoir un secret, et davantage à un gros fichier", () => {
    const { receiveWindowSeconds: least } = projectConfig.limits;
    expect(receiveWindowSeconds(0)).toBe(least);
    expect(receiveWindowSeconds(TEXT_CIPHERTEXT_BYTES)).toBe(least);
    // 100 Mo à 500 kbit/s : les 27 minutes que la documentation annonce.
    expect(receiveWindowSeconds(FILE_CIPHERTEXT_MAX_BYTES)).toBe(27 * 60);
  });

  it("garde les Durable Objects dans l'Union européenne et n'ouvre pas la création sans Access", () => {
    const vars = readWranglerConfig().vars as Record<string, string>;
    expect(vars.DO_JURISDICTION).toBe("eu");
    expect(vars).not.toHaveProperty("DEV_SKIP_ACCESS");
    const buckets = readWranglerConfig().r2_buckets as { jurisdiction?: string }[];
    expect(buckets.every((bucket) => bucket.jurisdiction === "eu")).toBe(true);
  });

  it("laisse R2 effacer de lui-même ce que le service aurait oublié, jamais avant l'heure", () => {
    const day = 24 * 3600;
    const { rules } = JSON.parse(readFileSync(new URL("../../r2-lifecycle.json", import.meta.url), "utf8")) as { rules: unknown };
    const after = (days: number) => ({ condition: { type: "Age", maxAge: days * day } });
    expect(rules).toEqual([
      { id: "purge", enabled: true, conditions: {}, deleteObjectsTransition: after(8), abortMultipartUploadsTransition: after(1) },
    ]);
    const { ttl, limits } = projectConfig;
    expect(Math.max(...ttl.optionsSeconds) + receiveWindowSeconds(FILE_CIPHERTEXT_MAX_BYTES)).toBeLessThan(8 * day);
    expect(limits.uploadWindowSeconds).toBeLessThan(day);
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

  it("garde le tableau de bord à part du site, relié au seul point d'entrée prévu", () => {
    const site = readWranglerConfig();
    const dashboard = readWranglerConfig("wrangler.dashboard.jsonc");
    expect(dashboard.name).toBe(dashboardConfig.id);
    expect(dashboard.routes).toEqual([{ pattern: dashboardConfig.domain, custom_domain: true }]);
    expect(dashboard.workers_dev).toBe(false);
    expect(dashboard.preview_urls).toBe(false);
    for (const same of ["account_id", "compatibility_date", "observability"]) expect(dashboard[same], same).toEqual(site[same]);
    // Tout passe par le Worker, qui dit à la page si la porte est ouverte et pose les protections de chaque fichier.
    expect(dashboard.assets).toEqual({ directory: "./dist/dashboard", binding: "ASSETS", run_worker_first: true });
    expect(dashboard.services).toEqual([{ binding: "SERVICE", service: projectConfig.id, entrypoint: "Operations" }]);
    // L'empreinte d'un lien de création ne s'écrit jamais ici : `pnpm passkey` la donne au Worker.
    expect(dashboard.vars).toEqual({ DO_JURISDICTION: "eu" });
    // Il ne touche directement ni aux fichiers ni aux secrets : il ne garde que sa passkey et ses sessions.
    expect(dashboard).not.toHaveProperty("r2_buckets");
    expect(dashboard.durable_objects).toEqual({ bindings: [{ name: "DOORKEEPER", class_name: "Doorkeeper" }] });
  });

  it("montre sur le tableau de bord des workflows qui existent", () => {
    for (const file of [dashboardConfig.testsWorkflow, projectConfig.evidence.dailyCheck]) {
      expect(existsSync(new URL(`../../.github/workflows/${file}`, import.meta.url)), file).toBe(true);
    }
  });

  it("respecte les limites de R2 et du plan gratuit", () => {
    // R2 : morceaux d'au moins 5 Mio (sauf le dernier), 10 000 au plus.
    expect(PART_BYTES).toBeGreaterThanOrEqual(5 * MIB);
    expect(partCountFor(FILE_CIPHERTEXT_MAX_BYTES)).toBeLessThanOrEqual(10_000);
    // Plan gratuit : corps de requête de 100 Mo au plus.
    expect(PART_BYTES).toBeLessThan(100 * 1000 * 1000);
    // Un texte chiffré, encodé en base64url dans du JSON, tient dans la limite du corps JSON.
    expect(Math.ceil((TEXT_CIPHERTEXT_BYTES * 4) / 3) + 512).toBeLessThan(projectConfig.limits.jsonBodyMaxBytes);
  });

  it("tient dans l'offre gratuite des Durable Objects, même au plafond du jour", () => {
    const { creations, bytes } = projectConfig.limits.daily;
    // Au plus une vingtaine d'écritures par secret, de sa création à la fin de sa trace,
    // essais ratés compris, une pour compter cette fin dans les totaux du jour, et 3 par morceau
    // de fichier, dont son volume au compteur du jour : l'offre en permet 100 000 par jour.
    const parts = creations + Math.ceil(bytes / PART_BYTES);
    expect(creations * 21 + parts * 3).toBeLessThan(100_000);
    // Environ 12 Ko pendant tout ce temps, un jour de plus pour l'arrondi, pour 5 Go en tout.
    const seconds = Math.max(...projectConfig.ttl.optionsSeconds) + projectConfig.limits.tombstoneSeconds + 24 * 3600;
    expect(creations * (seconds / (24 * 3600)) * 12 * 1024).toBeLessThan(5_000_000_000);
  });

  it("laisse au navigateur tous ses essais pour envoyer un morceau", () => {
    expect(projectConfig.limits.sendsPerPart).toBeGreaterThan(SEND_ATTEMPTS);
  });

  it("épingle la clé complète des mises en ligne signées d'avant GitHub", () => {
    // Une empreinte complète (40 caractères), jamais un identifiant court qu'on peut contrefaire.
    expect(deployConfig.signingKeyFingerprint).toMatch(/^[0-9A-F]{40}$/);
  });

  it("vérifie chaque jour les étiquettes avec la même clé et le même workflow que la mise en ligne", () => {
    const workflow = readWorkflow("integrity.yml");
    expect(workflow).toContain(`SIGNING_KEY: ${deployConfig.signingKeyFingerprint}`);
    expect(workflow).toContain(`gpg --batch --quiet --import ${deployConfig.publicKeyFile}`);
    expect(workflow).toContain(`actions/workflows/${deployConfig.workflow}/runs`);
    expect(workflow).toContain(`.name == "${deployConfig.environment}"`);
  });

  it("ne donne le jeton Cloudflare qu'à une seule étape, lancée à la main, sur main, après approbation", () => {
    for (const file of [deployConfig.workflow, deployConfig.passkeyWorkflow]) {
      const workflow = readWorkflow(file);
      // Lancé à la main seulement : ni par un commit, ni par une demande de fusion, ni par l'horloge.
      expect(workflow, file).toMatch(/^on:\n {2}workflow_dispatch:/m);
      expect(workflow, file).not.toMatch(/^ {2}(push|pull_request\w*|schedule|workflow_run):/m);
      expect(workflow, file).toContain(`environment: ${deployConfig.environment}`);
      expect(workflow, file).toContain("if: github.ref == 'refs/heads/main'");
      // Le jeton n'entre que dans une étape, et aucun clone ne garde d'accès au dépôt.
      expect(workflow.match(/secrets\.CLOUDFLARE_API_TOKEN/g), file).toHaveLength(1);
      expect(workflow, file).toContain("\npermissions:\n  contents: read\n");
      expect(workflow.match(/persist-credentials: false/g)?.length, file).toBe(workflow.match(/uses: actions\/checkout@/g)?.length);
    }
  });

  it("ne donne le droit de signer qu'au job qui ne lance ni le code du dépôt, ni ses dépendances", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
    const [others = "", attest = ""] = workflow.split("\n  attest:\n");
    // Le droit de lire, écrit noir sur blanc, et rien d'autre, quelle que soit la façon de l'écrire.
    expect(others).toContain("\npermissions:\n  contents: read\n");
    expect(others).not.toMatch(/\bwrite/);
    expect(attest).toContain("id-token: write");
    expect(attest).not.toMatch(/checkout|pnpm|node /);
  });

  it("garde de la place pour la longueur d'un texte une fois complété", () => {
    expect(projectConfig.limits.textMaxBytes + 4).toBeLessThanOrEqual(projectConfig.crypto.textPaddedBytes);
  });

  it("propose la durée par défaut parmi les choix", () => {
    expect(projectConfig.ttl.optionsSeconds).toContain(projectConfig.ttl.defaultSeconds);
  });

  it("donne dans le code de conduite l'adresse de signalement de la configuration", () => {
    // Le formulaire « Report a vulnerability » de GitHub crée un avis de sécurité : il ne
    // sert pas à signaler une personne. Le code de conduite renvoie à cette adresse.
    const { abuse } = projectConfig.contact;
    if (abuse === null) return;
    for (const file of ["CODE_OF_CONDUCT.md", "CODE_OF_CONDUCT.fr.md"]) {
      expect(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"), file).toContain(`<${abuse}>`);
    }
  });
});
