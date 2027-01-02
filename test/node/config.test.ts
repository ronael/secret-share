import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { UNKNOWN_PAGE_FILE } from "../../scripts/pages.mjs";
import { LONGEST_PAUSE_MS } from "../../src/cli/commands/await-answer";
import { NETWORK_PROBE_PATH } from "../../src/client/core/http";
import { SEND_ATTEMPTS } from "../../src/client/features/create/adapters/http-uploader";
import { dashboardPaths } from "../../src/dashboard/protocol";
import { dashboardConfig, deployConfig, pageTitle, projectConfig, publicPages } from "../../src/project/config";
import { DAY_MS } from "../../src/shared/day";
import { apiPaths } from "../../src/shared/protocol";
import {
  FILE_CIPHERTEXT_MAX_BYTES,
  PART_BYTES,
  partCountFor,
  TEXT_CIPHERTEXT_BYTES,
} from "../../src/shared/layout";
import { waitingPause } from "../../src/shared/pace";
import { receiveWindowSeconds } from "../../src/shared/receive-window";
import { WRITES_PER_PART, WRITES_PER_SECRET } from "../shared/writes";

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

  it("ne renvoie qu'à des preuves qui existent", () => {
    const { singleReadTest, dailyCheck, visitCheck } = projectConfig.evidence;
    expect(existsSync(new URL(`../../${singleReadTest}`, import.meta.url))).toBe(true);
    const workflow = readFileSync(new URL(`../../.github/workflows/${dailyCheck}`, import.meta.url), "utf8");
    expect(workflow).toMatch(/schedule:\s+- cron:/);
    expect(workflow).toContain("pnpm live-check");
    for (const guide of Object.values(visitCheck)) {
      const [file, heading] = guide.split("#");
      const titles = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8").matchAll(/^## (.+)$/gm);
      // GitHub fait d'un titre une ancre : en minuscules, un tiret à la place de chaque espace.
      expect([...titles].map(([, title = ""]) => title.toLowerCase().replaceAll(" ", "-")), guide).toContain(heading);
    }
  });

  it("n'appelle le Worker que pour l'API et la page de création, pas pour une adresse inconnue", () => {
    const assets = readWranglerConfig().assets as { not_found_handling: string; run_worker_first: string[] };
    expect(assets.not_found_handling).toBe("404-page");
    // 404.html n'est une page qu'aux adresses inconnues : demandé sous son nom, il en est une (test/worker/pages.test.ts).
    expect(assets.run_worker_first).toEqual(["/api/*", projectConfig.paths.create, "/404", UNKNOWN_PAGE_FILE]);
    for (const path of Object.values(apiPaths)) {
      const example = typeof path === "function" ? path(1) : path;
      expect(example.startsWith("/api/"), example).toBe(true);
    }
    // Pendant une coupure, la page sonde le réseau avec un fichier servi sans le Worker : gratuit.
    expect(existsSync(new URL(`../../public${NETWORK_PROBE_PATH}`, import.meta.url))).toBe(true);
    for (const path of [NETWORK_PROBE_PATH, ...publicPages().map((page) => page.path)]) {
      const viaWorker = (pattern: string) => (pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern);
      expect(assets.run_worker_first.some(viaWorker), path).toBe(false);
    }
  });

  it("donne à chaque page publique une adresse à elle, et l'accueil à tout lien de secret", () => {
    const paths = publicPages().map(({ path }) => path);
    expect(new Set(paths).size).toBe(paths.length);
    // Cloudflare enlève « / » et « .html » de la fin d'une adresse, et renvoie ailleurs qui les écrit.
    for (const path of paths) expect(path).toMatch(/^\/$|^(?:\/[a-z0-9-]+)+$/);
    // Un lien de secret s'ouvre dans la langue du navigateur : jamais à une adresse qui en impose une.
    expect(projectConfig.pages.home[projectConfig.fallbackLocale].path).toBe(projectConfig.paths.open);
  });

  it("ne sert ni la comparaison, ni les pages à lire, ni les demandes là où elles diraient faux", () => {
    const settings = projectConfig as { creation: string; comparison: boolean; guides: boolean };
    const { creation, comparison, guides } = settings;
    const withdrawn = (own: Partial<typeof settings>) => {
      Object.assign(settings, { creation: "public", comparison: true, guides: true, ...own });
      const served = new Set<string>(publicPages().map(({ name }) => name));
      return Object.keys(projectConfig.pages).filter((name) => !served.has(name)).toSorted();
    };
    try {
      expect(withdrawn({})).toEqual([]);
      expect(withdrawn({ comparison: false })).toEqual(["compare"]);
      expect(withdrawn({ guides: false })).toEqual(["sentPassword", "trust"]);
      expect(withdrawn({ creation: "private" })).toEqual(["compare", "request"]);
    } finally {
      Object.assign(settings, { creation, comparison, guides });
    }
  });

  it("commence le titre de l'accueil par le nom du site : l'onglet d'un secret le porte avant d'avoir le sien", () => {
    for (const locale of projectConfig.locales) expect(pageTitle("home", locale)).toMatch(new RegExp(`^${projectConfig.name.display} `));
  });

  it("tient l'archive de plusieurs fichiers dans ce que lisent tous les outils", () => {
    // Au-delà, le format ZIP demande une extension (ZIP64) que l'archive n'écrit pas.
    expect(projectConfig.limits.archiveMaxFiles).toBeLessThan(0xffff);
    expect(projectConfig.limits.fileMaxBytes).toBeLessThan(0xffffffff);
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
    // Le quota du jour vaut pour les deux Workers : celui-ci n'est appelé que pour sa page, où il écrit si la porte est ouverte, et pour son API.
    expect(dashboard.assets).toEqual({ directory: "./dist/dashboard", binding: "ASSETS", not_found_handling: "404-page", run_worker_first: ["/", "/api/*"] });
    for (const path of Object.values(dashboardPaths)) expect(path.startsWith("/api/"), path).toBe(true);
    expect(dashboard.services).toEqual([{ binding: "SERVICE", service: projectConfig.id, entrypoint: "Operations" }]);
    // L'empreinte d'un lien de création ne s'écrit jamais ici : `pnpm passkey` la donne au Worker.
    expect(dashboard.vars).toEqual({ DO_JURISDICTION: "eu" });
    // Il ne touche directement ni aux fichiers ni aux secrets : il ne garde que sa passkey et ses sessions.
    expect(dashboard).not.toHaveProperty("r2_buckets");
    expect(dashboard.durable_objects).toEqual({ bindings: [{ name: "DOORKEEPER", class_name: "Doorkeeper" }] });
  });

  it("donne à recopier une règle de débit qui couvre toutes les adresses qui réveillent un Worker", () => {
    const woken = ["wrangler.dashboard.jsonc", "wrangler.jsonc"].flatMap((file) => (readWranglerConfig(file).assets as { run_worker_first: string[] }).run_worker_first);
    const pages = woken.filter((path) => path !== "/api/*").map((path) => `"${path}"`);
    const rule = `starts_with(http.request.uri.path, "/api/") or http.request.uri.path in {${pages.join(" ")}}`;
    for (const guide of ["docs/deploy.md", "docs/deploy.fr.md"]) expect(readFileSync(new URL(`../../${guide}`, import.meta.url), "utf8"), guide).toContain(rule);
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
    const { calls, countedFailures, countedPartMinBytes, daily, lineShares, spareKeyUses } = projectConfig.limits;
    const { creations, bytes } = daily;
    // Ce qu'écrivent un secret, avec toutes les erreurs permises, et un morceau de fichier (test/shared/writes.ts), puis
    // une écriture par erreur que le service compte encore, et par requête qui compte pour 250 : l'offre en permet
    // 100 000 par jour. Au pire, un script renvoie le même petit morceau tant que le volume du jour l'accepte ;
    // ensuite, un morceau refusé n'écrit rien. Compter la part de chaque connexion n'en ajoute que 3 par jour, pour
    // l'effacer à minuit.
    const parts = Math.ceil(bytes / countedPartMinBytes);
    expect(creations * WRITES_PER_SECRET + parts * WRITES_PER_PART + countedFailures + calls.reports + 3).toBeLessThan(100_000);
    // Une demande n'écrit que 8 fois, mais chaque dépôt d'un double de sa clé et chaque essai de sa phrase écrit
    // aussi : il en faut assez pour qui y revient dix fois par jour pendant deux semaines. Une seule connexion, avec
    // toutes les demandes qu'elle peut créer un jour calme et tout ce qu'elles permettent, prend moins de la moitié de
    // ces écritures. Serrer davantage ne protégerait pas mieux : chaque écriture coûte déjà une requête au même script,
    // et l'offre permet autant de requêtes que d'écritures.
    const [quiet] = lineShares;
    expect(spareKeyUses).toBeGreaterThanOrEqual(10 * 14);
    expect((creations * quiet.from + quiet.share) * (8 + spareKeyUses)).toBeLessThan(50_000);
    // Environ 12 Ko pendant tout ce temps, un jour de plus pour l'arrondi, pour 5 Go en tout.
    const seconds = Math.max(...projectConfig.ttl.optionsSeconds) + projectConfig.limits.tombstoneSeconds + 24 * 3600;
    expect(creations * (seconds / (24 * 3600)) * 12 * 1024).toBeLessThan(5_000_000_000);
  });

  it("fait patienter de plus en plus ceux qui attendent une réponse, bien avant de fermer la création", () => {
    const { closesAt, pauses } = projectConfig.limits.calls;
    for (const [index, { from, seconds }] of pauses.entries()) {
      const next = pauses[index + 1];
      expect(from).toBeLessThan(closesAt);
      expect(next === undefined || (next.from > from && next.seconds > seconds), String(from)).toBe(true);
    }
    // Plus courte que la pause que l'outil prend de lui-même, la première ne ralentirait personne.
    expect(pauses[0].seconds * 1000).toBeGreaterThan(LONGEST_PAUSE_MS);
  });

  it("laisse un millier de personnes attendre toute la journée avec l'outil, au lieu de soixante-dix", () => {
    /** Les requêtes prises à minuit, minute par minute, si toutes attendaient déjà la veille et que le serveur leur conseille ces pauses-là. */
    function takenBy(people: number, advised: (calls: number, now: number) => number | null): number {
      const next = Array.from({ length: people }, () => 0);
      let calls = 0;
      for (let now = 0; now < DAY_MS; now += 60_000) {
        for (const [index, time] of next.entries()) {
          if (time > now) continue;
          calls += 1;
          next[index] = now + Math.max(LONGEST_PAUSE_MS, (advised(calls, now) ?? 0) * 1000);
        }
      }
      return calls;
    }
    expect(takenBy(70, () => null)).toBe(100_800);
    expect(takenBy(1_000, waitingPause)).toBeLessThan(90_000);
  });

  it("resserre la part de chaque connexion à mesure que la journée se remplit, sans couper un fichier commencé", () => {
    const { daily, lineShares, linePartsBeyondShare } = projectConfig.limits;
    for (const [index, { from, share }] of lineShares.entries()) {
      const next = lineShares[index + 1];
      expect(next === undefined || (next.from > from && next.share < share), String(from)).toBe(true);
    }
    expect(linePartsBeyondShare).toBeGreaterThanOrEqual(partCountFor(FILE_CIPHERTEXT_MAX_BYTES));
    // Combien de connexions il faut pour fermer la création : docs/security.fr.md en annonce plus de 260, pour 3 000 créations par jour. Une petite copie en demande moins.
    const needed = lineShares.reduce((lines, { from, share }, index) => lines + (daily.creations * ((lineShares[index + 1]?.from ?? 1) - from)) / share, 0);
    expect(needed).toBeGreaterThan(Math.min(260, (260 / 3_000) * daily.creations));
  });

  it("laisse au navigateur tous ses essais pour envoyer un morceau", () => {
    expect(projectConfig.limits.sendsPerPart).toBeGreaterThan(SEND_ATTEMPTS);
  });

  it("vérifie chaque jour l'étiquette auprès du même workflow et du même environnement que la mise en ligne", () => {
    const workflow = readWorkflow("integrity.yml");
    expect(workflow).toContain(`actions/workflows/${deployConfig.workflow}/runs`);
    expect(workflow).toContain(`.name == "${deployConfig.environment}"`);
  });

  it("publie l'image Docker au nom du compte qui tient le dépôt, en minuscules, ou n'en publie aucune", () => {
    // GitHub refuse une image au nom d'un autre, et Docker une majuscule : on ne le verrait qu'une fois le site en ligne.
    const [owner = ""] = (deployConfig.githubRepo ?? "").toLowerCase().split("/");
    expect(deployConfig.image ?? `ghcr.io/${owner}/aucune`).toMatch(new RegExp(String.raw`^ghcr\.io/${owner}/[a-z0-9][a-z0-9._-]*$`));
  });

  it("fait publier l'image Docker par le workflow que la mise en ligne lance", () => {
    // Un autre nom d'un côté ou de l'autre, et GitHub ne dirait rien : plus aucune image ne partirait.
    const workflow = readWorkflow(deployConfig.imageWorkflow);
    expect(workflow).toContain("\n  repository_dispatch:\n    types: [publish-image]\n");
    expect(workflow).toContain("run: node scripts/image.mjs --publish\n");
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

  it("fait signer les fichiers du site et ceux de l'outil en ligne de commande", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
    for (const list of ["manifest.json", "cli-manifest.json"]) expect(workflow).toMatch(new RegExp(`^ +dist/${list}$`, "m"));
    expect(workflow).toContain(" manifest.json cli-manifest.json > files.sha256\n");
  });

  it("garde de la place pour la longueur d'un texte une fois complété", () => {
    expect(projectConfig.limits.textMaxBytes + 4).toBeLessThanOrEqual(projectConfig.crypto.textPaddedBytes);
  });

  it("propose la durée par défaut parmi les choix", () => {
    expect(projectConfig.ttl.optionsSeconds).toContain(projectConfig.ttl.defaultSeconds);
    // Le secret qui répond à une demande dure autant que sa réponse.
    expect(projectConfig.ttl.optionsSeconds).toContain(projectConfig.limits.requestSeconds);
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
