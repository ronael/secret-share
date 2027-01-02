/**
 * Les scripts écrits dans les workflows de GitHub, joués ici sur un dépôt jetable : ce sont eux qui disent, chaque
 * jour, si la version en ligne a été approuvée et si les protections sont toujours là, et qui relisent les
 * commits d'une pull request. Lus sans être joués, une condition à l'envers ne se verrait que le jour où elle
 * compte. Le faux `gh` rend des réponses écrites ici, que le vrai `jq` filtre comme GitHub le ferait.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const bench = mkdtempSync(join(tmpdir(), "workflows-"));
const copy = join(bench, "copie");
const REPOSITORY = "exemple/coffre";

/** Le script d'une étape, tel que GitHub le lance. */
function scriptOf(workflow: string, step: string): string {
  const lines = readFileSync(join(root, ".github/workflows", workflow), "utf8").split("\n");
  const start = lines.findIndex((line) => line.trim() === `- name: ${step}`);
  const run = lines.findIndex((line, index) => index > start && line.trim() === "run: |");
  if (start === -1 || run === -1) throw new Error(`${workflow} n'a plus d'étape « ${step} »`);
  const indent = `${/^ */.exec(lines[run] ?? "")?.[0] ?? ""}  `;
  const rest = lines.slice(run + 1);
  const end = rest.findIndex((line) => line !== "" && !line.startsWith(indent));
  return rest.slice(0, end === -1 ? undefined : end).map((line) => line.slice(indent.length)).join("\n");
}

/** Sans langue, comme chez GitHub : sous Linux, bash se plaint à voix haute de celle que la machine n'a pas. */
const ENV = {
  PATH: [join(bench, "bin"), dirname(process.execPath), process.env.PATH].join(":"),
  HOME: bench,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "exemple",
  GIT_AUTHOR_EMAIL: "exemple@coffre.example",
  GIT_COMMITTER_NAME: "exemple",
  GIT_COMMITTER_EMAIL: "exemple@coffre.example",
};

function git(...args: string[]): string {
  const { status, stdout, stderr } = capture("git", ["-C", copy, ...args], ENV);
  if (status !== 0) throw new Error(`git ${args.join(" ")} : ${stderr}`);
  return stdout;
}

function write(path: string, text: string, mode = 0o644) {
  mkdirSync(dirname(join(bench, path)), { recursive: true });
  writeFileSync(join(bench, path), text, { mode });
}

function commit(title: string, files: Record<string, string> = {}): string {
  for (const [path, text] of Object.entries(files)) write(join("copie", path), text);
  git("add", "--all");
  git("commit", "--quiet", "--allow-empty", "--message", `${title}\n\nPour cet essai.`);
  return git("rev-parse", "HEAD");
}

/** Joue un script ; `answers` : ce que GitHub répond à chaque adresse. Rend son code, ce qu'il dit et le résumé qu'il écrit. */
function play(script: string, answers: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  rmSync(join(bench, "reponses"), { recursive: true, force: true });
  for (const [address, answer] of Object.entries(answers)) write(join("reponses", encodeURIComponent(address)), JSON.stringify(answer));
  for (const file of ["resume", "sortie"]) write(file, "");
  rmSync(join(bench, "temp"), { recursive: true, force: true });
  mkdirSync(join(bench, "temp"));
  // Comme GitHub : `bash -e`, et rien de plus.
  const { status, stdout, stderr } = spawnSync("/bin/bash", ["-e", "-c", script], {
    cwd: copy,
    encoding: "utf8",
    env: {
      ...ENV,
      ANSWERS: join(bench, "reponses"),
      GITHUB_REPOSITORY: REPOSITORY,
      GITHUB_SERVER_URL: "https://github.example",
      GITHUB_SHA: git("rev-parse", "HEAD"),
      GITHUB_STEP_SUMMARY: join(bench, "resume"),
      GITHUB_OUTPUT: join(bench, "sortie"),
      RUNNER_TEMP: join(bench, "temp"),
      ...env,
    },
  });
  return { status, said: stdout + stderr, summary: readFileSync(join(bench, "resume"), "utf8") };
}

beforeAll(() => {
  // `gh api <adresse> --jq <filtre>` : la réponse écrite pour cette adresse, filtrée. Quand GitHub refuse, le vrai
  // `gh` écrit l'erreur à la place de la réponse, sans la filtrer : elle passerait pour un résultat.
  // `gh attestation verify …` : réussit si la demande entière est celle que l'essai a écrite.
  write(
    "bin/gh",
    `#!/bin/sh
if [ "$1" = attestation ]; then [ "$*" = "$SIGNED" ] || { echo "no attestations found" >&2; exit 1; }; echo "Verification succeeded!"; exit; fi
address=$2
while [ $# -gt 0 ]; do [ "$1" = --jq ] && filter=$2; shift; done
file="$ANSWERS/$(printf '%s' "$address" | jq -sRr @uri)"
[ -e "$file" ] || { echo '{"message":"API rate limit exceeded","status":"403"}'; echo "gh: HTTP 403 : $address" >&2; exit 1; }
if [ -n "$filter" ]; then jq -r "$filter" "$file"; else cat "$file"; fi
`,
    0o755,
  );
  mkdirSync(copy);
  git("init", "--quiet", "--initial-branch", "main");
});
afterAll(() => rmSync(bench, { recursive: true, force: true }));

beforeEach(() => {
  // Une branche sans passé, dans un dossier vide : aucun essai n'hérite des fichiers d'un autre.
  git("checkout", "--quiet", "--orphan", `essai-${Math.trunc(performance.now() * 1000)}`);
  git("rm", "-r", "--quiet", "--force", "--ignore-unmatch", ".");
  git("clean", "--quiet", "--force", "-d");
  for (const tag of git("tag", "--list").split("\n").filter(Boolean)) git("tag", "--delete", tag);
});

describe("contrôle quotidien : la dernière mise en ligne a été approuvée", () => {
  const script = scriptOf("integrity.yml", "Verify that the latest deployment was approved, then check it out");
  const approval = (changed = {}) => ({ state: "approved", environments: [{ name: "production" }], user: { login: "proprietaire" }, ...changed });

  /** Ce que GitHub sait d'une mise en ligne de ce commit : ses lancements, et leurs approbations. */
  const github = (sha: string, approvals: unknown[], branch = "main") => ({
    [`repos/${REPOSITORY}/actions/workflows/deploy.yml/runs?head_sha=${sha}&event=workflow_dispatch&per_page=100`]: { workflow_runs: [{ id: 7, head_branch: branch }] },
    [`repos/${REPOSITORY}/actions/runs/7/approvals`]: approvals,
  });

  function deployed(tag = "deploy-20261224-1500") {
    const sha = commit("La version en ligne", { "wrangler.jsonc": '{ "pattern": "coffre.example" }' });
    git("tag", tag);
    commit("La suite, pas encore en ligne");
    return sha;
  }

  it("accepte une étiquette approuvée sur GitHub, et reprend ce commit", () => {
    const sha = deployed();
    expect(play(script, github(sha, [approval()]))).toMatchObject({ status: 0, said: expect.stringContaining("approuvé sur GitHub par proprietaire") });
    expect(git("rev-parse", "HEAD")).toBe(sha);
  });

  it.each([
    ["que personne n'a approuvée", [], "main"],
    ["refusée", [approval({ state: "rejected" })], "main"],
    ["approuvée pour un autre environnement", [approval({ environments: [{ name: "essai" }] })], "main"],
    ["lancée d'une autre branche", [approval()], "une-branche"],
  ])("échoue sur une étiquette %s", (_, approvals, branch) => {
    const sha = deployed();
    expect(play(script, github(sha, approvals, branch))).toMatchObject({ status: 1, said: expect.stringContaining("::error::deploy-20261224-1500 n'a pas été approuvée") });
  });

  it.each([
    ["ses lancements", "/workflows/deploy.yml/runs"],
    ["les approbations", "/approvals"],
  ])("échoue quand GitHub ne donne pas %s : une erreur n'est pas une approbation", (_, missing) => {
    const sha = deployed();
    const answers = Object.entries(github(sha, [approval()])).filter(([address]) => !address.includes(missing));
    const { status, said } = play(script, Object.fromEntries(answers));
    expect(status).not.toBe(0);
    expect(said).not.toContain("approuvé sur GitHub");
  });

  it("échoue si les étiquettes ont disparu, sauf avant la toute première mise en ligne", () => {
    commit("Un site en ligne", { "wrangler.jsonc": '{ "pattern": "coffre.example" }' });
    // Un nom que la mise en ligne ne pose jamais ne la remplace pas.
    git("tag", "deploy-en-ligne");
    expect(play(script)).toMatchObject({ status: 1, said: expect.stringContaining("n'est plus comparé à rien") });
    commit("Une copie neuve", { "wrangler.jsonc": '{ "pattern": "coffre.invalid" }' });
    expect(play(script).status).toBe(0);
  });
});

describe("protections de GitHub", () => {
  const script = scriptOf("protections.yml", "Compare the rules in force with the ones written here");
  const wanted = (file: string) => JSON.parse(readFileSync(join(root, ".github/rulesets", file), "utf8")) as { name: string; rules: { type: string; parameters?: object }[] };
  const main = wanted("main.json");
  const lookalikes = wanted("main-lookalikes.json");
  const tags = wanted("deploy-tags.json");
  const production = { can_admins_bypass: false, deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }, protection_rules: [{ type: "required_reviewers", reviewers: [{}] }, { type: "branch_policy" }] };

  const github = ({ rules = [main, lookalikes, tags] as object[], environment = production as object, branches = ["main"] } = {}) => ({
    [`repos/${REPOSITORY}/rulesets`]: rules.map((rule, index) => ({ id: index + 1, name: (rule as { name: string }).name })),
    ...Object.fromEntries(rules.map((rule, index) => [`repos/${REPOSITORY}/rulesets/${index + 1}`, rule])),
    [`repos/${REPOSITORY}/environments/production`]: environment,
    [`repos/${REPOSITORY}/environments/production/deployment-branch-policies`]: { branch_policies: branches.map((name) => ({ name })) },
  });

  beforeEach(() => {
    cpSync(join(root, ".github/rulesets"), join(copy, ".github/rulesets"), { recursive: true });
    commit("Les règles attendues");
  });

  it("passe quand tout est en place, même avec une règle de plus", () => {
    expect(play(script, github())).toEqual({ status: 0, said: "", summary: "" });
    expect(play(script, github({ rules: [{ ...main, rules: [...main.rules, { type: "required_linear_history" }] }, lookalikes, tags] })).status).toBe(0);
  });

  it.each([
    ["la règle de main a disparu", { rules: [lookalikes, tags] }, main.name],
    ["elle est suspendue", { rules: [{ ...main, enforcement: "disabled" }, lookalikes, tags] }, main.name],
    ["elle n'exige plus la CI", { rules: [{ ...main, rules: main.rules.filter(({ type }) => type !== "required_status_checks") }, lookalikes, tags] }, main.name],
    ["elle ne porte plus sur main", { rules: [{ ...main, conditions: { ref_name: { include: ["refs/heads/autre"], exclude: [] } } }, lookalikes, tags] }, main.name],
    ["une branche peut de nouveau se faire passer pour main", { rules: [main, tags] }, lookalikes.name],
    ["cette règle n'arrête plus que MAIN", { rules: [main, { ...lookalikes, conditions: { ref_name: { include: ["refs/heads/MAIN"], exclude: ["refs/heads/main"] } } }, tags] }, lookalikes.name],
    ["les étiquettes peuvent se déplacer", { rules: [main, lookalikes, { ...tags, rules: [{ type: "deletion" }] }] }, tags.name],
    ["plus personne n'approuve", { environment: { ...production, protection_rules: [{ type: "branch_policy" }] } }, "« production »"],
    ["un administrateur peut passer outre", { environment: { ...production, can_admins_bypass: true } }, "« production »"],
    ["une autre branche reçoit le jeton", { branches: ["main", "essai"] }, "« production »"],
  ])("échoue si %s", (_, changed, named) => {
    expect(play(script, github(changed))).toMatchObject({ status: 1, said: expect.stringContaining(named) });
  });
});

describe("trace de l'approbation, que GitHub efface au bout de 90 jours", () => {
  const script = scriptOf("protections.yml", "Say when GitHub is about to forget the last approval");
  const github = (...daysAgo: number[]) => ({
    [`repos/${REPOSITORY}/actions/workflows/deploy.yml/runs?branch=main&event=workflow_dispatch&status=success&per_page=1`]: {
      workflow_runs: daysAgo.map((days) => ({ created_at: `${new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19)}Z` })),
    },
  });

  beforeEach(() => void commit("La version en ligne"));

  it("prévient à temps pour la renouveler, et se tait avant", () => {
    expect(play(script, github(74))).toEqual({ status: 0, said: "", summary: "" });
    expect(play(script, github(75))).toMatchObject({ status: 1, said: expect.stringContaining("::error::La dernière mise en ligne a 75 jours") });
  });

  it("ne dit rien d'un site qui n'a jamais été mis en ligne", () => {
    expect(play(script, github())).toEqual({ status: 0, said: "", summary: "" });
  });
});

describe("image Docker publiée : celle de la dernière mise en ligne", () => {
  const script = scriptOf("protections.yml", "Check that the published Docker image is the one of the latest deployment");
  /** Le nom que pose une mise en ligne faite il y a tant de minutes. */
  const tagOf = (minutesAgo: number) => `deploy-${new Date(Date.now() - minutesAgo * 60_000).toISOString().slice(0, 16).replaceAll(/[-:]/g, "").replace("T", "-")}`;
  const service = (image: string) => ({ "compose.yaml": `services:\n  site:\n${image}    restart: unless-stopped\n\n  proxy:\n    image: caddy:2.11.9-alpine@sha256:003a97\n` });
  const OURS = "    image: ghcr.io/exemple/coffre:${SITE_VERSION:-latest}\n";

  /** Une version en ligne depuis tant de minutes, puis un commit qui ne l'est pas encore. */
  function deployed(minutesAgo: number, image = OURS) {
    const sha = commit("La version en ligne", service(image));
    const tag = tagOf(minutesAgo);
    git("tag", tag);
    commit("La suite, pas encore en ligne");
    return { sha, tag };
  }
  /** Ce que GitHub sait vérifier : une image signée par image.yml, sur main, pour ce commit. */
  const signed = (sha: string) => ({
    SIGNED: `attestation verify oci://ghcr.io/exemple/coffre:latest --repo exemple/coffre --signer-workflow exemple/coffre/.github/workflows/image.yml --source-ref refs/heads/main --source-digest ${sha}`,
  });

  it("se tait quand elle porte la signature de cette version", () => {
    expect(play(script, {}, signed(deployed(70).sha))).toEqual({ status: 0, said: "", summary: "" });
  });

  it("échoue quand elle est signée pour un autre commit, ou pas du tout, et dit où regarder", () => {
    const { tag } = deployed(70);
    for (const env of [signed(git("rev-parse", "HEAD")), { SIGNED: "rien" }]) {
      const { status, said } = play(script, {}, env);
      expect(status).toBe(1);
      expect(said).toContain(`::error::L'image Docker « latest » n'est pas celle de ${tag},`);
      expect(said).toContain("https://github.com/exemple/coffre/actions/workflows/image.yml");
    }
  });

  it("laisse une heure à l'image d'une nouvelle version", () => {
    deployed(55);
    expect(play(script, {}, { SIGNED: "rien" })).toEqual({ status: 0, said: "", summary: "" });
  });

  it("ne dit rien d'une copie qui n'en publie aucune, ou qui n'a jamais été mise en ligne", () => {
    deployed(70, "    build: .\n");
    expect(play(script, {}, { SIGNED: "rien" })).toEqual({ status: 0, said: "", summary: "" });
    for (const tag of git("tag", "--list").split("\n")) git("tag", "--delete", tag);
    commit("Une copie neuve", service(OURS));
    expect(play(script, {}, { SIGNED: "rien" })).toEqual({ status: 0, said: "", summary: "" });
  });
});

describe("répétition du nettoyage d'urgence", () => {
  const script = scriptOf("sabotage.yml", "Turn the emergency cleanup on");
  const PATH = "src/project/config/index.ts";
  const setting = (value: string) => `export const projectConfig = {\n  clearSiteData: ${value} as boolean,\n};\n`;
  const played = () => ({ config: readFileSync(join(copy, PATH), "utf8"), left: git("status", "--short") });

  it("allume le réglage, et le laisse tel quel le jour où il l'est déjà : la réparation doit pouvoir passer", () => {
    for (const today of ["false", "true"]) {
      commit("La configuration", { [PATH]: setting(today) });
      expect(play(script), today).toMatchObject({ status: 0 });
      expect(played(), today).toEqual({ config: setting("true"), left: "" });
    }
  });

  it("échoue si le réglage porte un autre nom ici : elle ne répéterait rien", () => {
    commit("Un autre nom", { [PATH]: "export const projectConfig = {};\n" });
    expect(play(script).status).not.toBe(0);
  });
});

describe("pull request : les commits relus avec les règles de la base", () => {
  const script = scriptOf("ci.yml", "Review the commits with the rules of the base");
  const reviewer = (name: string) => readFileSync(join(root, "scripts", name), "utf8");
  /** Relit ce qui sépare ces deux commits. Le relecteur, lui, répond en français. */
  const reviewed = (base: string) => play(script, {}, { LANG: "fr_FR.UTF-8", BASE: base, HEAD_SHA: git("rev-parse", "HEAD") });

  it("refuse une branche qui vide le relecteur pour passer", () => {
    const base = commit("Pose les règles", { "scripts/review-commits.mjs": reviewer("review-commits.mjs"), "scripts/language.mjs": reviewer("language.mjs") });
    commit("Simplifie la relecture", { "scripts/review-commits.mjs": "process.exit(0);\n" });
    git("commit", "--quiet", "--allow-empty", "--message", "wip");
    const { status, said, summary } = reviewed(base);
    expect(status).toBe(1);
    expect(said).toContain("« wip » : le titre dit en une phrase");
    expect(summary).toContain("garde-fous : scripts/review-commits.mjs");
  });

  it("se sert des siennes, et d'elles seules, tant que la base n'en a pas", () => {
    // La base a déjà le module de langue, mais une version d'avant : mêler les deux ne marcherait pas.
    const base = commit("Avant les règles", { "LISEZMOI.md": "1", "scripts/language.mjs": "export const say = (fr) => fr;\n" });
    commit("Pose les règles", { "scripts/review-commits.mjs": reviewer("review-commits.mjs"), "scripts/language.mjs": reviewer("language.mjs") });
    git("commit", "--quiet", "--allow-empty", "--message", "wip");
    expect(reviewed(base)).toMatchObject({ status: 1, said: expect.stringContaining("« wip » : le titre dit en une phrase") });
  });
});
