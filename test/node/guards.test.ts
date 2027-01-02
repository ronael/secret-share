/**
 * Les garde-fous : ce que personne, ni une personne ni un agent, ne desserre en passant.
 *
 * Chaque valeur attendue est écrite ici en toutes lettres, jamais relue dans le fichier qu'elle garde : un
 * test qui compare un réglage à lui-même reste vert quand on l'affaiblit. Un changement voulu se fait donc
 * aussi ici, dans un commit qui dit pourquoi, et que la relecture voit (scripts/review-commits.mjs).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sonarjs from "eslint-plugin-sonarjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import oxlint from "../../oxlint.config";
import { contentSecurityPolicy, HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, securityHeaders } from "../../src/shared/security-headers";
import { trackedFiles } from "./support/tracked";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** Les lignes qui comptent d'un fichier de réglages : ni commentaire, ni ligne vide. */
function settings(path: string, comment = "#"): string[] {
  return read(path)
    .split("\n")
    .filter((line) => line.trim() !== "" && !line.trimStart().startsWith(comment));
}

/** Un fichier JSON, commentaires de ligne compris. */
function json(path: string): Record<string, unknown> {
  return JSON.parse(settings(path, "//").join("\n")) as Record<string, unknown>;
}

/** Tout le code du dépôt. */
const sources = trackedFiles("*.ts", "*.tsx", "*.mjs");

describe("garde-fous : ce que le navigateur reçoit", () => {
  it("ne retire ni n'assouplit aucun en-tête de sécurité", () => {
    const policy = (connect: string) =>
      `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src ${connect}; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'`;
    expect(securityHeaders(false)).toEqual({
      "Content-Security-Policy": policy("'self'"),
      "Permissions-Policy": "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    expect(HTTPS_ONLY_HEADERS).toEqual({ "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload" });
    expect(PAGE_CACHE_CONTROL).toBe("no-store, no-transform");
    // Le tableau de bord interroge GitHub en plus ; le reste est à l'identique.
    expect(contentSecurityPolicy(["https://api.exemple.fr"])).toBe(policy("'self' https://api.exemple.fr"));
  });

  it("ne fait contacter aucun autre site par le HTML des pages", () => {
    // La CSP n'arrête ni « preconnect » ni « dns-prefetch » : le navigateur y donnerait l'adresse du visiteur.
    for (const page of ["public/index.html", "src/dashboard/client/index.html"]) {
      const addresses = [...read(page).matchAll(/<(\w+)[^>]*?\b(?:href|src|action|data|srcset|poster)="([^"]*)"/g)].map(([, tag = "", address = ""]) => ({ tag, address }));
      expect(addresses.length, page).toBeGreaterThan(1);
      const elsewhere = addresses.filter(({ address }) => !/^\/(?!\/)|^\{\{|^#/.test(address));
      expect(elsewhere, page).toEqual([]);
      expect(read(page), page).not.toMatch(/preconnect|dns-prefetch|http-equiv/i);
    }
  });
});

describe("garde-fous : la configuration de Cloudflare", () => {
  const site = json("wrangler.jsonc");
  const dashboard = json("wrangler.dashboard.jsonc");

  it("n'a aucune clé que personne n'a relue", () => {
    // Un collecteur de traces, un envoi de journaux, un service de plus : tout cela s'ajoute par une clé.
    const shared = ["$schema", "account_id", "assets", "compatibility_date", "durable_objects", "exports", "main", "name", "observability", "preview_urls", "routes", "vars", "workers_dev"];
    expect(Object.keys(site).toSorted()).toEqual([...shared, "r2_buckets", "ratelimits"].toSorted());
    expect(Object.keys(dashboard).toSorted()).toEqual([...shared, "compatibility_flags", "services"].toSorted());
    expect(dashboard.compatibility_flags).toEqual(["global_fetch_strictly_public"]);
  });

  it("ne garde aucune ligne par requête", () => {
    // docs/security.fr.md : ni adresse IP, ni chemin conservés.
    // Une trace dirait de chaque demande la clé R2 touchée, donc l'identifiant du secret : éteintes en toutes lettres.
    for (const config of [site, dashboard]) expect(config.observability).toEqual({ enabled: true, logs: { invocation_logs: false }, traces: { enabled: false } });
  });

  it("garde chaque classe d'objets, avec ce qu'elle a déjà rangé", () => {
    // Retirer ou renommer une classe effacerait en ligne tous les secrets qu'elle garde.
    const sqlite = { type: "durable-object", storage: "sqlite" };
    expect(site.exports).toEqual({ SecretBox: sqlite, DailyBudget: sqlite });
    expect(dashboard.exports).toEqual({ Doorkeeper: sqlite });
  });
});

describe("garde-fous : les paquets", () => {
  const manifest = json("package.json") as Record<string, Record<string, string>> & { pnpm: Record<string, string[]> };

  it("n'a dans package.json aucune clé que personne n'a relue", () => {
    // « resolutions », « overrides », « imports » ou « workspaces » changent ce qui s'installe ou ce qui se charge.
    expect(Object.keys(manifest).toSorted()).toEqual(["dependencies", "devDependencies", "engines", "license", "name", "packageManager", "pnpm", "private", "scripts", "type"]);
  });

  it("ne livre au navigateur que React et Motion, à une version exacte", () => {
    // Chaque bibliothèque livrée voit les secrets en clair.
    expect(Object.keys(manifest.dependencies ?? {})).toEqual(["motion", "react", "react-dom"]);
    for (const [name, version] of Object.entries(manifest.dependencies ?? {})) expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("épingle aussi les outils, sauf les types de Node, qui suivent la version prise en charge", () => {
    const loose = Object.entries(manifest.devDependencies ?? {}).filter(([, version]) => !/^\d+\.\d+\.\d+$/.test(version));
    expect(loose.map(([name]) => name)).toEqual(["@types/node"]);
  });

  it("ne lance rien à l'installation, sinon deux outils connus", () => {
    // Un script d'installation tournerait sur le poste de qui récupère le dépôt, avant toute relecture.
    const lifecycle = ["preinstall", "install", "postinstall", "prepare", "prepublish", "prepack", "postpack", "dependencies"];
    expect(Object.keys(manifest.scripts ?? {}).filter((name) => lifecycle.includes(name))).toEqual([]);
    expect(manifest.pnpm).toEqual({ onlyBuiltDependencies: ["esbuild", "workerd"], ignoredBuiltDependencies: ["@parcel/watcher"] });
    for (const hook of [".pnpmfile.cjs", ".pnpmfile.mjs", ".npmrc"]) expect(existsSync(join(root, hook)), hook).toBe(false);
  });

  it("laisse passer sept jours avant une version neuve, et refuse ce qui ne vient pas du registre", () => {
    expect(settings("pnpm-workspace.yaml")).toEqual([
      "minimumReleaseAge: 10080",
      "trustPolicy: no-downgrade",
      "trustPolicyExclude:",
      "  - undici-types@6.21.0",
      "blockExoticSubdeps: true",
      "strictDepBuilds: true",
      "autoInstallPeers: false",
      "peerDependencyRules:",
      "  ignoreMissing:",
      "    - eslint",
    ]);
    // Le verrou aussi : chaque paquet a une empreinte, et aucun ne vient d'une archive ou d'un dépôt git.
    const resolutions = [...read("pnpm-lock.yaml").matchAll(/^ {4}resolution: (.+)$/gm)].map(([, resolution = ""]) => resolution);
    expect(resolutions.length).toBeGreaterThan(200);
    expect(resolutions.filter((resolution) => !/^\{integrity: sha512-[\w+/=]+\}$/.test(resolution))).toEqual([]);
  });
});

describe("garde-fous : la CI", () => {
  const workflows = readdirSync(join(root, ".github/workflows")).map((file) => ({ file, lines: settings(`.github/workflows/${file}`) }));
  /** Les seuls droits d'écriture, et le job qui a chacun : poser l'étiquette d'une mise en ligne, publier l'image Docker, signer. */
  const WRITES: Record<string, Record<string, string[]>> = {
    "ci.yml": { attest: ["id-token", "attestations"] },
    "deploy.yml": { deploy: ["contents"] },
    "image.yml": { publish: ["packages"], attest: ["id-token", "attestations"] },
  };
  /** Les seules conditions : une étape sautée compte comme réussie, un contrôle exigé et sauté aussi. */
  const CONDITIONS: Record<string, string[]> = {
    "ci.yml": ["github.event_name == 'pull_request'", "github.event_name == 'push' && !github.event.repository.private"],
    "deploy.yml": ["github.ref == 'refs/heads/main'", "github.ref == 'refs/heads/main'"],
    "image.yml": ["github.ref == 'refs/heads/main'", "needs.publish.outputs.digest != '' && !github.event.repository.private"],
    "integrity.yml": ["steps.deployed.outputs.tag != ''", "steps.deployed.outputs.tag != ''"],
    "passkey.yml": ["github.ref == 'refs/heads/main'"],
    "sabotage.yml": ["always()"],
  };

  /** Le texte de chaque job d'un workflow, par son nom. */
  function jobTexts(file: string): Record<string, string> {
    const [, jobs = ""] = settings(`.github/workflows/${file}`).join("\n").split("\njobs:\n");
    return Object.fromEntries(jobs.split(/^ {2}(?=[\w-]+:$)/m).filter(Boolean).map((job) => [job.slice(0, job.indexOf(":")), job]));
  }

  /** Ce que lance chaque job, dans l'ordre : ses commandes, et les actions qu'il emploie. */
  function jobsOf(file: string): Record<string, string[]> {
    const steps = (job: string) => [...job.matchAll(/^ {6}(?:- | {2})(?:uses: actions\/([\w-]+)@.*|run: (.+))$/gm)].map(([, action, command = ""]) => action ?? command);
    return Object.fromEntries(Object.entries(jobTexts(file)).map(([name, job]) => [name, steps(job)]));
  }

  /** Ce qu'un job fixe avant ses étapes : sa machine, ce qu'il attend, ses droits, ce qu'il rend. */
  const setupOf = (job = "") => job.split("\n").slice(1, job.split("\n").indexOf("    steps:"));

  /** Les droits d'écriture que demande un texte. */
  const writesOf = (text: string) => [...text.matchAll(/([\w-]+): write\b/g)].map(([, right = ""]) => right);

  it.each(workflows)("ne donne à $file que les droits, les déclencheurs et les conditions prévus", ({ file, lines }) => {
    const text = lines.join("\n");
    const triggers = [.../^on:\n((?: {2}.*\n)+)/m.exec(text)?.[1]?.matchAll(/^ {2}(\w+):/gm) ?? []].map(([, name = ""]) => name);
    expect(triggers.length).toBeGreaterThan(0);
    // « pull_request_target », « issue_comment » ou « workflow_run » donneraient nos droits au code d'un inconnu.
    // « repository_dispatch » demande le droit d'écrire dans le dépôt : la mise en ligne s'en sert pour lancer l'image, et elle seule.
    const allowed = ["push", "pull_request", "schedule", "workflow_dispatch", ...(file === "image.yml" ? ["repository_dispatch"] : [])];
    for (const trigger of triggers) expect(allowed).toContain(trigger);
    expect(text).toMatch(/^permissions:\n {2}contents: read\n(?: {2}actions: read\n)?(?! )/m);
    expect(writesOf(text.split("\njobs:\n")[0] ?? "")).toEqual([]);
    expect(Object.fromEntries(Object.entries(jobTexts(file)).map(([job, each]) => [job, writesOf(each)]).filter(([, rights = []]) => rights.length > 0))).toEqual(WRITES[file] ?? {});
    expect(text).not.toMatch(/write-all|continue-on-error|pull_request_target/);
    expect([...text.matchAll(/^\s*(?:- )?if: (.+)$/gm)].map(([, condition = ""]) => condition)).toEqual(CONDITIONS[file] ?? []);
  });

  it.each(workflows)("n'emploie dans $file que des actions de GitHub, épinglées par empreinte, et le verrou des paquets", ({ lines }) => {
    const uses = lines.filter((line) => /\buses:/.test(line));
    for (const line of uses) expect(line).toMatch(/uses: actions\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    expect(lines.filter((line) => line.includes("persist-credentials: false"))).toHaveLength(uses.filter((line) => line.includes("actions/checkout@")).length);
    // Un cache rempli par un autre lancement entrerait ici sans passer par le verrou.
    expect(lines.filter((line) => line.includes("package-manager-cache: false"))).toHaveLength(uses.filter((line) => line.includes("actions/setup-node@")).length);
    expect(lines.filter((line) => /^\s*(?:- )?(?:uses: actions\/cache|cache:)/.test(line))).toEqual([]);
    for (const line of lines.filter((each) => /\bpnpm (?:i|install|add|update|dlx)\b/.test(each))) expect(line).toMatch(/(?:run: |^ +)pnpm install --frozen-lockfile(?: --ignore-scripts)?$/);
    // Rien ne se télécharge en dehors du verrou, et rien d'extérieur n'entre dans une commande.
    for (const line of lines) expect(line).not.toMatch(/\b(?:npx|npm|yarn|curl|wget|pip|brew|apt-get)\b|\bsecrets\.(?!CLOUDFLARE_API_TOKEN\b)/);
    for (const line of lines.filter((each) => each.includes("${{"))) expect(line).toMatch(/^\s*(?:- )?(?!run:)[\w-]+: /);
  });

  it("joue tous les contrôles, puis construit et signe loin de leurs paquets", () => {
    expect(jobsOf("ci.yml")).toEqual({
      // Les gardes d'abord, par leur propre commande : une pull request pourrait vider « pnpm check » de ce qu'il lance.
      check: ["checkout", "setup-node", "|", "corepack enable", "pnpm install --frozen-lockfile", "node_modules/.bin/vitest run --config vitest.node.config.ts test/node/guards.test.ts", "pnpm check", "pnpm e2e"],
      build: ["checkout", "setup-node", "corepack enable", "pnpm install --frozen-lockfile", "node scripts/build.mjs", "upload-artifact"],
      // Ses étapes, toutes : récupérer les listes d'empreintes, les réunir, les signer. Rien du dépôt ne tourne ici.
      attest: ["download-artifact", String.raw`jq -r 'to_entries[] | "\(.value)  \(.key[1:])"' manifest.json cli-manifest.json > files.sha256`, "attest"],
    });
    expect(settings(".github/workflows/ci.yml")).toContain("    needs: [check, build]");
  });

  it("ne donne à la CI aucun réglage qui raccourcirait un contrôle", () => {
    // « FIRST_PROBLEM_ONLY » saute le tableau de bord, « DRAWS » compte les suites tirées au hasard.
    const [, ...blocks] = settings(".github/workflows/ci.yml").join("\n").split(/^ +env:\n/m);
    const names = blocks.flatMap((block) => block.split(/^(?! {6,10}[A-Z_]+: )/m).slice(0, 1).join("").match(/[A-Z_]+(?=: )/g) ?? []);
    expect(names).toEqual(["WRANGLER_SEND_METRICS", "BASE", "HEAD_SHA"]);
  });

  it("ne lance à côté du jeton Cloudflare que ce qui s'en sert : ni construction, ni script d'installation", () => {
    const alone = ["checkout", "setup-node", "corepack enable", "pnpm install --frozen-lockfile --ignore-scripts"];
    const page = ["checkout", "setup-node", "node scripts/deploy.mjs --summary"];
    expect(jobsOf("deploy.yml")).toEqual({
      changes: page,
      build: ["checkout", "setup-node", "corepack enable", "pnpm install --frozen-lockfile", "node scripts/build.mjs", "upload-artifact"],
      // Le dernier : GitHub oublie une approbation dès qu'on refait un job qui vient après elle sans refaire celui-ci. Le
      // contrôle quotidien, puis chaque mise en ligne, diraient alors que personne n'a approuvé la version en ligne.
      deploy: [...alone, "download-artifact", "node scripts/deploy.mjs --ci"],
    });
    expect(jobsOf("passkey.yml")).toEqual({ changes: page, save: [...alone, "node scripts/passkey.mjs --ci"] });
    // Le jeton n'entre que dans la dernière étape de ces deux jobs, que GitHub fait approuver. Rien d'autre ne l'a, ni avant, ni après.
    for (const [file, job, waits] of [["deploy.yml", "deploy", "[changes, build]"], ["passkey.yml", "save", "changes"]] as const) {
      const { [job]: approved = "" } = jobTexts(file);
      expect(approved.split("\n")).toEqual(expect.arrayContaining([`    needs: ${waits}`, "    environment: production"]));
      expect(approved.split("      - ").at(-1)).toContain("secrets.CLOUDFLARE_API_TOKEN");
      expect(settings(`.github/workflows/${file}`).join("\n").replace(approved, "")).not.toMatch(/environment:|secrets\./);
    }
    // Un dossier caché resterait sinon en route, et la mise en ligne refuserait des fichiers justes.
    expect(settings(".github/workflows/deploy.yml").map((line) => line.trim())).toContain("include-hidden-files: true");
    // Ce que la personne compare avant d'approuver : le titre porte le réglage que son poste affiche.
    expect(settings(".github/workflows/passkey.yml")).toContain("run-name: Passkey link ${{ inputs.setting }}");
  });

  it("essaie l'image Docker sur les deux sortes de processeurs, puis la publie, et la fait signer par un job qui ne lance rien d'autre", () => {
    expect(jobsOf("image.yml")).toEqual({
      image: ["checkout", "setup-node", "corepack enable", "pnpm install --frozen-lockfile", "pnpm image"],
      // La branche d'abord, lettre à lettre : le « if » de GitHub confond « MAIN » et « main ». Puis l'image, qui se
      // construit dans Docker : aucun paquet ne s'installe sur la machine qui a le droit de publier.
      publish: ['test "$GITHUB_REF" = refs/heads/main', "checkout", "setup-node", "node scripts/image.mjs --publish"],
      attest: ["attest"],
    });
    expect((json("package.json") as Record<string, Record<string, string>>).scripts?.image).toBe("node scripts/build.mjs && node scripts/image.mjs");
    const { image, publish = "", attest = "" } = jobTexts("image.yml");
    // Chaque machine de la liste essaie l'image, et aucune n'en est retirée.
    expect(setupOf(image)).toEqual([
      "    runs-on: ${{ matrix.machine }}",
      "    timeout-minutes: 15",
      "    strategy:",
      "      fail-fast: false",
      "      matrix:",
      "        machine: [ubuntu-24.04, ubuntu-24.04-arm]",
    ]);
    expect(setupOf(publish)).toEqual([
      // La machine qui publie ne démarre que l'une des deux : l'essai de l'autre doit avoir réussi.
      "    needs: image",
      "    if: github.ref == 'refs/heads/main'",
      "    runs-on: ubuntu-24.04",
      "    timeout-minutes: 15",
      "    permissions:",
      "      contents: read",
      "      actions: read",
      "      packages: write",
      // Vide, l'empreinte ferait sauter la signature, et le lancement resterait vert.
      "    outputs:",
      "      name: ${{ steps.publish.outputs.name }}",
      "      digest: ${{ steps.publish.outputs.digest }}",
    ]);
    // Sans l'histoire du dépôt, elle ne saurait pas si une autre mise en ligne a suivi cette version, et ne publierait plus rien.
    expect(publish.split("\n")).toEqual(expect.arrayContaining(["          fetch-depth: 0", "        id: publish"]));
    expect(attest.split("\n")).toEqual(
      expect.arrayContaining(["    needs: publish", "          subject-name: ${{ needs.publish.outputs.name }}", "          subject-digest: ${{ needs.publish.outputs.digest }}"]),
    );
    // Une publication à la fois, et aucune coupée en route.
    expect(settings(".github/workflows/image.yml").join("\n")).toContain("\nconcurrency:\n  group: image-${{ github.ref }}\n  cancel-in-progress: ${{ github.event_name == 'pull_request' }}\n");
  });

  it("exige sur main les contrôles que la CI joue vraiment, sans exception pour personne", () => {
    const ruleset = json(".github/rulesets/main.json") as { bypass_actors: unknown[]; rules: { type: string; parameters?: { required_status_checks?: { context: string }[] } }[] };
    expect(ruleset.bypass_actors).toEqual([]);
    expect(ruleset.rules.map(({ type }) => type)).toEqual(["deletion", "non_fast_forward", "pull_request", "required_status_checks"]);
    const wanted = ruleset.rules.flatMap(({ parameters }) => parameters?.required_status_checks ?? []).map(({ context }) => context);
    expect(wanted).toEqual(["check", "build", "sabotage"]);
    // Un nom que plus aucun job ne porte bloquerait toute fusion ; un job renommé ne serait plus exigé.
    const jobs = [...Object.keys(jobsOf("ci.yml")), ...Object.keys(jobsOf("sabotage.yml"))];
    expect(wanted.filter((name) => !jobs.includes(name))).toEqual([]);
  });

  it("ne laisse personne créer de branche MAIN ou Main, que les conditions de GitHub prendraient pour main", () => {
    expect(json(".github/rulesets/main-lookalikes.json")).toEqual({
      name: "MAIN, Main : aucune branche ne se fait passer pour main",
      target: "branch",
      enforcement: "active",
      bypass_actors: [],
      conditions: { ref_name: { include: ["refs/heads/[mM][aA][iI][nN]"], exclude: ["refs/heads/main"] } },
      rules: [{ type: "creation" }],
    });
  });

  it("fait poser par le guide toutes les règles que le contrôle quotidien exige", () => {
    const rules = readdirSync(join(root, ".github/rulesets")).map((file) => file.replace(/\.json$/, ""));
    for (const guide of ["docs/deploy.md", "docs/deploy.fr.md"]) {
      const [, given = ""] = /^ *for rules in (.+); do gh api /m.exec(read(guide)) ?? [];
      expect(given.split(" ").toSorted(), guide).toEqual(rules.toSorted());
    }
  });

  it("joue chaque liste de fautes à chaque pull request, parcours dans Chrome compris", () => {
    const [, matrix = ""] = /^ {8}faults: \[(.+)\]$/m.exec(settings(".github/workflows/sabotage.yml").join("\n")) ?? [];
    const lists = readdirSync(join(root, "test/sabotages")).map((file) => file.replace(/\.ts$/, "")).filter((name) => name !== "sabotage");
    expect(matrix.split(", ").toSorted()).toEqual([...lists, "--e2e --part 1/4", "--e2e --part 2/4", "--e2e --part 3/4", "--e2e --part 4/4"].toSorted());
    const ready = ["checkout", "setup-node", "corepack enable", "pnpm install --frozen-lockfile"];
    expect(jobsOf("sabotage.yml")).toEqual({
      faults: [...ready, "pnpm sabotage $FAULTS"],
      emergency: [...ready, "|", "pnpm check", "pnpm e2e"],
      sabotage: ['test "$RESULTS" = "success success"'],
    });
    // La répétition du nettoyage d'urgence compte autant : le seul job qu'exige GitHub attend les deux.
    expect(settings(".github/workflows/sabotage.yml").map((line) => line.trim())).toEqual(
      expect.arrayContaining(["needs: [faults, emergency]", "RESULTS: ${{ needs.faults.result }} ${{ needs.emergency.result }}", 'run: test "$RESULTS" = "success success"']),
    );
  });

  it("compare le site et les protections chaque jour, et échoue au premier écart", () => {
    for (const file of ["integrity.yml", "protections.yml"]) {
      expect(settings(`.github/workflows/${file}`).filter((line) => line.includes("cron:")).map((line) => line.trim()), file).toEqual([expect.stringMatching(/^- cron: "\d+ \d+ \* \* \*"$/)]);
    }
    expect(settings(".github/workflows/integrity.yml").at(-1)?.trim()).toBe("pnpm live-check");
  });
});

/** Ce qui fait taire un contrôle, dans un commentaire. */
const DIRECTIVES = [/^(?:oxlint|eslint)-\w/, /^eslint [\w/-]+:/, /^@ts-\w/, /^NOSONAR/, /^(?:v8|c8|istanbul) ignore/];
const EXCEPTION = /^oxlint-disable-next-line [\w/-]+ -- .{15,}/;

describe("garde-fous : le linter, les types et les tests", () => {
  const scripts = (json("package.json") as Record<string, Record<string, string>>).scripts ?? {};

  it("lance tout d'une seule commande", () => {
    expect(scripts.check).toBe("pnpm typecheck && pnpm lint && pnpm test && node scripts/hooks.mjs --remind");
    expect(scripts.lint).toBe("oxlint --deny-warnings --report-unused-disable-directives");
    expect(scripts.test).toBe("node scripts/build.mjs && vitest run --config vitest.node.config.ts && vitest run --config vitest.worker.config.ts && vitest run --config vitest.server.config.ts");
    const configs = ["tsconfig.client.json", "tsconfig.cli.json", "tsconfig.worker.json", "tsconfig.server.json", "test/tsconfig.node.json", "test/tsconfig.worker.json"];
    expect(scripts.typecheck).toBe(["pnpm types", ...configs.map((config) => `tsc -p ${config}`)].join(" && "));
  });

  it("garde des types stricts, sans exception par dossier", () => {
    const strict = ["strict", "noUncheckedIndexedAccess", "exactOptionalPropertyTypes", "noImplicitOverride", "noImplicitReturns", "noFallthroughCasesInSwitch", "isolatedModules", "verbatimModuleSyntax"];
    const base = json("tsconfig.base.json").compilerOptions as Record<string, unknown>;
    for (const option of strict) expect(base[option], option).toBe(true);
    for (const config of ["tsconfig.client.json", "tsconfig.cli.json", "tsconfig.worker.json", "tsconfig.server.json", "test/tsconfig.node.json", "test/tsconfig.worker.json"]) {
      const { extends: from, compilerOptions, exclude } = json(config) as { extends: string; compilerOptions: object; exclude?: string[] };
      expect(from, config).toMatch(/^\.\.?\/tsconfig\.base\.json$/);
      expect(Object.keys(compilerOptions).filter((option) => !["lib", "types", "jsx", "allowJs", "resolveJsonModule"].includes(option)), config).toEqual([]);
      expect(exclude, config).toBeUndefined();
    }
  });

  it("n'éteint aucune règle de plus, ni pour tous, ni pour quelques fichiers", () => {
    const { rules = {}, overrides = [], ...others } = oxlint as { rules?: Record<string, unknown>; overrides?: { files: string[]; rules: Record<string, unknown> }[] };
    expect(others).toEqual({
      plugins: ["typescript", "unicorn", "oxc", "react", "import", "vitest"],
      categories: { correctness: "error", suspicious: "error" },
      jsPlugins: ["./scripts/sonarjs-for-oxlint.mjs"],
      ignorePatterns: ["dist/**", "worker-configuration.d.ts", "dashboard-configuration.d.ts"],
    });
    const recommended = sonarjs.configs.recommended.rules as Record<string, unknown>;
    expect(Object.fromEntries(Object.entries(rules).filter(([name]) => name.startsWith("sonarjs/")))).toEqual(recommended);
    expect(Object.entries(rules).filter(([name, level]) => !name.startsWith("sonarjs/") && level === "off").map(([name]) => name).toSorted()).toEqual([
      "react/exhaustive-effect-dependencies",
      "react/react-in-jsx-scope",
      "react/refs",
      "react/set-state-in-effect",
      "unicorn/consistent-function-scoping",
    ]);
    for (const rule of ["no-console", "react/no-danger", "react/rules-of-hooks", "react/exhaustive-deps", "react/jsx-key"]) expect(rules[rule], rule).toBe("error");
    // Les exceptions par fichiers, une à une.
    expect(overrides.map((override) => Object.keys(override.rules))).toEqual([
      ["sonarjs/super-linear-regex", "sonarjs/no-hardcoded-ip", "no-console"],
      ["sonarjs/no-os-command-from-path", "no-console"],
      ["sonarjs/cognitive-complexity"],
      ["sonarjs/no-nested-conditional"],
    ]);
    // La dette du 22 décembre 2026 ne s'allonge pas : un fichier de plus dans ces listes est refusé.
    const debt = overrides.slice(2).flatMap(({ files }) => files);
    const frozen = [
      "scripts/live-check.mjs",
      "src/client/design-system/ActionBar.tsx",
      "src/client/features/create/components/Composer.tsx",
      "src/client/features/create/components/CreatePanel.tsx",
      "src/client/features/create/store.ts",
      "src/client/features/landing/components/CipherField.tsx",
      "src/client/features/landing/components/StepScene.tsx",
      "src/client/features/open/components/Envelope.tsx",
      "src/client/features/open/components/FilePanel.tsx",
      "src/client/features/open/components/TextPanel.tsx",
      "src/client/features/open/store.ts",
      "src/worker/index.ts",
    ];
    expect(debt.filter((file) => !frozen.includes(file))).toEqual([]);
  });

  describe("le linter mord", () => {
    // SonarJS gardait les imports du premier fichier lu pour tous les autres (scripts/sonarjs-for-oxlint.mjs), et
    // l'ordre de lecture change d'une fois à l'autre. « a » et « e » font donc le même tirage : dans un fichier qui
    // importe du chiffrement, c'est une faute, et sinon, non. Que l'un ou l'autre soit lu d'abord, un mélange se voit.
    const files = {
      "a.ts": "export const roll = Math.random();\n",
      "b.test.ts": `import { expect, it } from "vitest";
it("ne vérifie rien", () => {});
it.only("isole", () => { expect([1].length).toBe(1); });
it.skip("saute", () => { expect(1).toBe(1); });
it("n'attend pas", () => { expect(Promise.resolve(1)).resolves.toBe(1); });
`,
      "c.ts": `import { createCipheriv, createHash } from "node:crypto";
import { request } from "node:https";
export const token = Math.random().toString(36);
export const digest = createHash("md5").update("x").digest("hex");
export const cipher = createCipheriv("des-ede3-cbc", "k", "i");
export const run = (code: string) => eval(code);
export const tell = (link: string) => { console.log(link); };
request({ hostname: "x.example", rejectUnauthorized: false });
`,
      "d.tsx": "export const Page = ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: html }} />;\n",
      "e.ts": 'import "node:crypto";\nexport const roll = Math.random();\n',
    };
    const folder = mkdtempSync(join(tmpdir(), "linter-"));
    let said = "";
    beforeAll(() => {
      for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
      said = spawnSync(join(root, "node_modules/.bin/oxlint"), ["--config", join(root, "oxlint.config.ts"), folder], { encoding: "utf8" }).stdout;
    });
    afterAll(() => rmSync(folder, { recursive: true, force: true }));

    it.each([
      ["b.test.ts", "sonarjs(assertions-in-tests)"],
      ["b.test.ts", "sonarjs(prefer-specific-assertions)"],
      ["b.test.ts", "sonarjs(async-test-assertions)"],
      ["b.test.ts", "vitest(no-focused-tests)"],
      ["b.test.ts", "vitest(no-disabled-tests)"],
      ["c.ts", "sonarjs(pseudo-random)"],
      ["c.ts", "sonarjs(hashing)"],
      ["c.ts", "sonarjs(no-weak-cipher)"],
      ["c.ts", "sonarjs(code-eval)"],
      ["c.ts", "sonarjs(unverified-certificate)"],
      ["c.ts", "eslint(no-console)"],
      ["d.tsx", "react(no-danger)"],
      ["e.ts", "sonarjs(pseudo-random)"],
    ])("dans %s : %s", (file, rule) => {
      expect(said.split("\n").filter((line) => line.includes(file) && line.includes(rule))).not.toEqual([]);
    });

    it("ne prête pas à un fichier les imports d'un autre", () => {
      expect(said.split("\n").filter((line) => line.includes("a.ts"))).toEqual([]);
    });
  });

  it("n'accepte d'exception que sur une ligne, pour une règle nommée, avec sa raison", () => {
    const wrong = sources
      .flatMap((path) =>
        read(path)
          .split("\n")
          .flatMap((line, index) => {
            const comment = /(?:^|[^"'`])(?:\/\/|\/\*)\s*(.+)$/.exec(line)?.[1] ?? "";
            if (!DIRECTIVES.some((directive) => directive.test(comment)) || EXCEPTION.test(comment)) return [];
            return [`${path}:${index + 1} : ${comment}`];
          }),
      );
    expect(wrong).toEqual([]);
  });

  it("joue tous les tests, toujours, et le même nombre de suites tirées au hasard", () => {
    const node = settings("vitest.node.config.ts", "//").join("\n");
    const worker = settings("vitest.worker.config.ts", "//").join("\n");
    const server = settings("vitest.server.config.ts", "//").join("\n");
    expect(node).toContain('include: ["test/node/**/*.test.ts"]');
    expect(worker).toContain('include: ["test/worker/**/*.test.ts"]');
    // Sans Cloudflare, ceux du Worker se rejouent tous, sauf ceux du tableau de bord, qui n'y est pas, et des fonctions que seul Cloudflare a.
    expect(server).toContain('include: ["test/worker/**/*.test.ts", "test/server/**/*.test.ts"]');
    expect(server).toContain('exclude: ["test/worker/{base64url,cbor,challenge,dashboard,entrance,passkey}.test.ts"]');
    for (const config of [worker, server]) expect(config).toContain("provide: { seed: Number(process.env.SEED ?? 1), draws: Number(process.env.DRAWS ?? 100) }");
    // Un test relancé jusqu'à ce qu'il passe, sauté, ou une suite arrêtée en route : tout cela serait vert.
    for (const config of [node, worker, server.replace(/^ *exclude: .*$/m, "")]) {
      expect(config).not.toMatch(/\b(?:exclude|retry|bail|allowOnly|passWithNoTests|dangerouslyIgnoreUnhandledErrors|onUnhandledError|testNamePattern|skip)\b/);
    }
    // Un fichier de test posé ailleurs ne serait jamais joué.
    expect(sources.filter((path) => /\.(?:test|spec)\./.test(path) && !/^test\/(?:node|worker|server)\/.*\.test\.ts$/.test(path))).toEqual([]);
  });

  it("n'écrit aucune valeur attendue que vitest peut récrire de lui-même", () => {
    // « vitest -u » remplace un instantané par ce que rend le code du moment, faute comprise.
    expect(sources.filter((path) => /^test\/(?!sabotages\/|node\/guards\.)/.test(path) && /toMatch(?:Inline|File)?Snapshot/.test(read(path)))).toEqual([]);
  });

  it("ne saute un test que là où c'est écrit ici", () => {
    const conditional = sources
      .filter((path) => path.startsWith("test/") && path !== "test/node/guards.test.ts")
      .flatMap((path) => (read(path).match(/\b(?:describe|it|test)(?:\.\w+)*\.(?:skipIf|runIf)\(/g) ?? []).map(() => path));
    expect(conditional).toEqual([
      // Trois comportements que Windows n'a pas, et un que seul macOS a.
      "test/node/cli/build.test.ts",
      "test/node/cli/build.test.ts",
      "test/node/cli/build.test.ts",
      "test/node/cli/commands.test.ts",
      // Sans dépôt git : une archive téléchargée.
      "test/node/commit.test.ts",
      // Ce qu'une copie du projet retire ou change.
      "test/node/comparison.test.ts",
      "test/node/deploy.test.ts",
      "test/node/public-pages.test.ts",
      "test/node/served-headers.test.ts",
    ]);
  });
});

describe("garde-fous : les agents de code", () => {
  const agents = read("AGENTS.md");

  it("donne à tous les mêmes consignes, assez courtes pour être lues en entier", () => {
    // Lancé depuis un dossier parent, Claude Code montre la première ligne sans charger le fichier : la phrase le dit.
    expect(read("CLAUDE.md")).toMatch(/^@AGENTS\.md\n\nSi les consignes d'`AGENTS\.md` ne s'affichent pas .*, lis ce fichier en entier avant d'écrire/);
    // Antigravity coupe à 24 000 octets, et une longue liste est moins bien suivie.
    expect(Buffer.byteLength(agents)).toBeLessThan(24_000);
    expect(agents.split("\n").length).toBeLessThan(120);
  });

  it("n'y cite que des commandes, des fichiers et des règles qui existent", () => {
    const { scripts = {} } = json("package.json") as Record<string, Record<string, string>>;
    const commands = [...agents.matchAll(/`pnpm ([\w:-]+)/g)].map(([, name = ""]) => name);
    expect(commands.length).toBeGreaterThan(5);
    expect(commands.filter((name) => !(name in scripts) && name !== "vitest")).toEqual([]);
    const paths = [...agents.matchAll(/`((?:src|test|scripts)\/[\w./-]*|\.(?:claude|codex)\/|[A-Za-z][\w.-]*\.(?:md|ts))`/g)].map(([, path = ""]) => path);
    expect(paths.length).toBeGreaterThan(8);
    expect(paths.filter((path) => !existsSync(join(root, path)))).toEqual([]);
    const hooks = [...agents.matchAll(/hook `([\w-]+)`/g)].map(([, name = ""]) => name);
    expect(hooks.filter((name) => !existsSync(join(root, ".githooks", name)))).toEqual([]);
  });

  it("leur fait peser chaque ajout avant de le proposer, et dire où l'écrire", () => {
    const [, section = ""] = /^## Avant de proposer un ajout, même minuscule\n([\s\S]*?)^## /m.exec(agents) ?? [];
    expect(section.match(/^- .+? \? /gm)).toHaveLength(6);
    expect(section).toContain("Dans le doute, c'est non.");
    const [, heading = ""] = /sous « ([^»]+) »/.exec(section) ?? [];
    expect(heading).not.toBe("");
    expect(read(".github/pull_request_template.md")).toContain(`· ${heading}\n`);
  });

  it("ne laisse aux réglages d'agents que refuser ou demander", () => {
    // Un hook, un serveur MCP ou une permission glissés dans une pull request agiraient sur le poste de quiconque
    // ouvre ce dossier avec un agent. Des vers s'en servent depuis l'été 2026.
    const places = [".claude", ".codex", ".gemini", ".agents", ".agent", ".cursor", ".opencode", ".kimi-code", ".vscode", ".github/hooks", ".github/copilot-instructions.md", ".mcp.json", "opencode.json", "opencode.jsonc", "GEMINI.md", "CLAUDE.local.md", "AGENTS.override.md"];
    expect(trackedFiles(...places)).toEqual([".claude/settings.json", ".codex/rules/project.rules"]);
    const claude = json(".claude/settings.json") as { permissions: Record<string, unknown> };
    expect(Object.keys(claude)).toEqual(["$schema", "permissions"]);
    expect(Object.keys(claude.permissions)).toEqual(["disableBypassPermissionsMode", "deny", "ask"]);
    expect(claude.permissions.disableBypassPermissionsMode).toBe("disable");
    expect(claude.permissions.deny).toEqual(expect.arrayContaining(["Bash(*pending_deployments*)", "Bash(*gh auth token*)", "Bash(*security find-*-password*)", "Bash(*wrangler* deploy*)", "Bash(*wrangler*--temporary*)"]));
    expect(claude.permissions.ask).toEqual(expect.arrayContaining(["Bash(*git push*)", "Bash(*--no-verify*)", "Bash(*gh api*-X*)", "Edit(/.github/**)", "Edit(/.claude/**)", "Edit(/test/node/guards.test.ts)"]));
    const codex = settings(".codex/rules/project.rules").join("\n");
    // Sans « decision », une règle de Codex vaut « allow ».
    expect(codex.match(/decision = "(?:prompt|forbidden)"/g)).toHaveLength(codex.match(/prefix_rule\(/g)?.length ?? 0);
    expect(codex).not.toMatch(/"allow"|host_executable/);
  });
});
