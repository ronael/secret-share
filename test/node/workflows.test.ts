/**
 * Les scripts écrits dans les workflows de GitHub, joués ici sur un dépôt jetable : ce sont eux qui disent si
 * une mise en ligne a été approuvée, ce qu'on va approuver, et si les protections sont toujours là. Lus sans
 * être joués, une condition à l'envers ne se verrait que le jour où elle compte. Le faux `gh` rend des réponses
 * écrites ici, que le vrai `jq` filtre comme GitHub le ferait.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";
import { deployConfig } from "../../src/project/config";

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

const ENV = {
  PATH: [join(bench, "bin"), dirname(process.execPath), process.env.PATH].join(":"),
  HOME: bench,
  LC_ALL: "fr_FR.UTF-8",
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
  // `gh api <adresse> --jq <filtre>` et `gh run list … --jq <filtre>` : la réponse écrite pour cette adresse, filtrée.
  write(
    "bin/gh",
    `#!/bin/sh
address=$2; [ "$1" = run ] && address="run $2"
while [ $# -gt 0 ]; do [ "$1" = --jq ] && filter=$2; shift; done
file="$ANSWERS/$(printf '%s' "$address" | jq -sRr @uri)"
[ -e "$file" ] || { echo "HTTP 404 : $address" >&2; exit 1; }
if [ -n "$filter" ]; then jq -r "$filter" "$file"; else cat "$file"; fi
`,
    0o755,
  );
  // Un vrai gpg demanderait une vraie clé : celui-ci rend la signature que décrit l'essai.
  write("bin/gpg", `#!/bin/sh\ncase "$*" in *--import*) exit 0;; esac\n[ -n "$SIGNED_BY" ] || exit 1\ncat > /dev/null; echo "[GNUPG:] NEWSIG"; echo "[GNUPG:] GOODSIG X x"; echo "[GNUPG:] VALIDSIG X 2026-12-23 1 0 4 0 22 10 00 $SIGNED_BY"\n`, 0o755);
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
  const KEY = deployConfig.signingKeyFingerprint;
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
    expect(play(script, github(sha, [approval()]), { SIGNING_KEY: KEY })).toMatchObject({ status: 0, said: expect.stringContaining("approuvé sur GitHub par proprietaire") });
    expect(git("rev-parse", "HEAD")).toBe(sha);
  });

  it("accepte une étiquette d'avant GitHub, signée par la clé de déploiement, et aucune autre clé", () => {
    commit("La version en ligne", { "wrangler.jsonc": "{}" });
    git("-c", "gpg.program=true", "tag", "--annotate", "--message", "Déploiement\n-----BEGIN PGP SIGNATURE-----\n\nx\n-----END PGP SIGNATURE-----", "deploy-20261223-1857");
    expect(play(script, {}, { SIGNING_KEY: KEY, SIGNED_BY: KEY })).toMatchObject({ status: 0, said: expect.stringContaining("signé par la clé") });
    expect(play(script, github(git("rev-parse", "HEAD"), []), { SIGNING_KEY: KEY, SIGNED_BY: "A".repeat(40) }).status).toBe(1);
  });

  it.each([
    ["que personne n'a approuvée", [], "main"],
    ["refusée", [approval({ state: "rejected" })], "main"],
    ["approuvée pour un autre environnement", [approval({ environments: [{ name: "essai" }] })], "main"],
    ["lancée d'une autre branche", [approval()], "une-branche"],
  ])("échoue sur une étiquette %s", (_, approvals, branch) => {
    const sha = deployed();
    expect(play(script, github(sha, approvals, branch), { SIGNING_KEY: KEY })).toMatchObject({ status: 1, said: expect.stringContaining("::error::deploy-20261224-1500 n'a été ni approuvée") });
  });

  it("échoue si les étiquettes ont disparu, sauf avant la toute première mise en ligne", () => {
    commit("Un site en ligne", { "wrangler.jsonc": '{ "pattern": "coffre.example" }' });
    expect(play(script, {}, { SIGNING_KEY: KEY })).toMatchObject({ status: 1, said: expect.stringContaining("n'est plus comparé à rien") });
    commit("Une copie neuve", { "wrangler.jsonc": '{ "pattern": "coffre.invalid" }' });
    expect(play(script, {}, { SIGNING_KEY: KEY }).status).toBe(0);
  });
});

describe("mise en ligne : ce qu'on lit avant d'approuver", () => {
  const script = scriptOf("deploy.yml", "Show what goes live");
  const ci = (conclusion: string | null, status = "completed") => ({ "run list": [{ status, conclusion }] });

  it("nomme les fichiers qui décident de ce qui est testé, chiffré ou mis en ligne, avec leurs différences", () => {
    commit("La version en ligne", { "src/crypto/keys.ts": "1", ".github/workflows/ci.yml": "1", "README.md": "1" });
    git("tag", "deploy-20261224-1500");
    commit("Change le chiffrement", { "src/crypto/keys.ts": "2", ".github/workflows/ci.yml": "2", "README.md": "2", "AGENTS.md": "1", "pnpm-lock.yaml": "1" });
    const { status, summary } = play(script, ci("success"));
    expect(status).toBe(0);
    expect(summary).toContain("Change le chiffrement");
    expect(summary).toContain(`compare/deploy-20261224-1500...${git("rev-parse", "HEAD")}`);
    expect([...summary.matchAll(/^- `(.+)`$/gm)].map(([, file]) => file)).toEqual([".github/workflows/ci.yml", "AGENTS.md", "pnpm-lock.yaml", "src/crypto/keys.ts"]);
  });

  it.each([
    ["rouge", ci("failure")],
    ["en cours", ci(null, "in_progress")],
    ["absente", { "run list": [] }],
  ])("s'arrête avant de demander l'accord si la CI est %s", (_, answers) => {
    commit("La version en ligne");
    git("tag", "deploy-20261224-1500");
    commit("La suite");
    expect(play(script, answers)).toMatchObject({ status: 1, said: expect.stringContaining("rien ne part") });
  });
});

describe("protections de GitHub", () => {
  const script = scriptOf("protections.yml", "Compare the rules in force with the ones written here");
  const wanted = (file: string) => JSON.parse(readFileSync(join(root, ".github/rulesets", file), "utf8")) as { name: string; rules: { type: string; parameters?: object }[] };
  const main = wanted("main.json");
  const tags = wanted("deploy-tags.json");
  const production = { can_admins_bypass: false, deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }, protection_rules: [{ type: "required_reviewers", reviewers: [{}] }, { type: "branch_policy" }] };

  const github = ({ rules = [main, tags] as object[], environment = production as object, branches = ["main"] } = {}) => ({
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
    expect(play(script, github({ rules: [{ ...main, rules: [...main.rules, { type: "required_linear_history" }] }, tags] })).status).toBe(0);
  });

  it.each([
    ["la règle de main a disparu", { rules: [tags] }, main.name],
    ["elle est suspendue", { rules: [{ ...main, enforcement: "disabled" }, tags] }, main.name],
    ["elle n'exige plus la CI", { rules: [{ ...main, rules: main.rules.filter(({ type }) => type !== "required_status_checks") }, tags] }, main.name],
    ["elle ne porte plus sur main", { rules: [{ ...main, conditions: { ref_name: { include: ["refs/heads/autre"], exclude: [] } } }, tags] }, main.name],
    ["les étiquettes peuvent se déplacer", { rules: [main, { ...tags, rules: [{ type: "deletion" }] }] }, tags.name],
    ["plus personne n'approuve", { environment: { ...production, protection_rules: [{ type: "branch_policy" }] } }, "« production »"],
    ["un administrateur peut passer outre", { environment: { ...production, can_admins_bypass: true } }, "« production »"],
    ["une autre branche reçoit le jeton", { branches: ["main", "essai"] }, "« production »"],
  ])("échoue si %s", (_, changed, named) => {
    expect(play(script, github(changed))).toMatchObject({ status: 1, said: expect.stringContaining(named) });
  });
});

describe("pull request : les commits relus avec les règles de la base", () => {
  const script = scriptOf("ci.yml", "Review the commits with the rules of the base");
  const reviewer = (name: string) => readFileSync(join(root, "scripts", name), "utf8");

  it("refuse une branche qui vide le relecteur pour passer", () => {
    const base = commit("Pose les règles", { "scripts/review-commits.mjs": reviewer("review-commits.mjs"), "scripts/language.mjs": reviewer("language.mjs") });
    commit("Simplifie la relecture", { "scripts/review-commits.mjs": "process.exit(0);\n" });
    git("commit", "--quiet", "--allow-empty", "--message", "wip");
    const { status, said, summary } = play(script, {}, { BASE: base, HEAD_SHA: git("rev-parse", "HEAD") });
    expect(status).toBe(1);
    expect(said).toContain("« wip » : le titre dit en une phrase");
    expect(summary).toContain("garde-fous : scripts/review-commits.mjs");
  });

  it("se sert des siennes tant que la base n'en a pas", () => {
    const base = commit("Avant les règles", { "LISEZMOI.md": "1" });
    commit("Pose les règles", { "scripts/review-commits.mjs": reviewer("review-commits.mjs"), "scripts/language.mjs": reviewer("language.mjs") });
    git("commit", "--quiet", "--allow-empty", "--message", "wip");
    expect(play(script, {}, { BASE: base, HEAD_SHA: git("rev-parse", "HEAD") }).status).toBe(1);
  });
});
