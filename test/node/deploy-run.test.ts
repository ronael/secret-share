/**
 * La mise en ligne, jouée pour de vrai dans une copie jetable : le vrai script, un vrai dépôt git, mais un
 * faux GitHub, un faux wrangler, et aucun réseau. Rien ne part, et aucun vrai jeton n'est lu. Chaque essai
 * dit ce qui doit l'arrêter, et ce qui ne doit alors pas être parti. D'abord la page qu'on lit avant
 * d'approuver (--summary), puis ce qui tourne une fois l'approbation donnée (--ci).
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";
import { MARKS } from "../../scripts/original.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const bench = mkdtempSync(join(tmpdir(), "mise-en-ligne-"));
const copy = join(bench, "copie");
const origin = join(bench, "origine.git");
const journal = join(bench, "journal");
const page = join(bench, "page.md");
const TOKEN = "jeton-cloudflare-d-essai";
const GITHUB = "jeton-github-d-essai";

/** Note l'appel, et qui reçoit quel jeton : seulement wrangler celui de Cloudflare, seulement gh celui de GitHub. */
const NOTE = `echo "$(basename "$0") $* [cloudflare:\${CLOUDFLARE_API_TOKEN:-non}] [github:\${GH_TOKEN:-non}] [vers:$CLOUDFLARE_API_BASE_URL]" >> "$JOURNAL"`;

const TOOLS = {
  "bin/gh": `#!/bin/sh
${NOTE}
case "$*" in
  "run list"*"--workflow ci.yml"*) printf '%s' "$CI_RUN" ;;
  # Quelqu'un d'autre a lancé le même workflow au même moment : le sien est le plus récent.
  "run list"*passkey.yml*) [ -e "$BENCH/lance" ] && echo '[{"databaseId":8,"url":"https://github.example/autre","displayTitle":"Passkey link autre"},{"databaseId":9,"url":"https://github.example/9","displayTitle":"Passkey link '"$(cat "$BENCH/lance")"'"}]' || echo '[]' ;;
  "run list"*) [ -e "$BENCH/lance" ] && echo '[{"databaseId":9,"url":"https://github.example/9","displayTitle":"Deploy"}]' || echo '[]' ;;
  "run view "[89]" "*) echo '{"status":"completed","conclusion":"success"}' ;;
  "run view"*) printf '%s' "$CI_JOBS" ;;
  "run download"*) while [ $# -gt 0 ]; do [ "$1" = --dir ] && cp "$BENCH"/ci/*.json "$2"; shift; done ;;
  "workflow run"*) printf '%s' "$*" | sed 's/.*setting=//' > "$BENCH/lance" ;;
  "api "*"/runs/7/approvals"*) echo "$APPROVED" ;;
  "api "*"/approvals"*) echo 1 ;;
  "api "*"/runs?head_sha="*) echo "$RUNS" ;;
  "api "*"/dispatches"*) [ -z "$NO_IMAGE" ] || { echo "HTTP 502" >&2; exit 1; } ;;
  "api "*"/git/refs"*) git -C "$BENCH/origine.git" tag "$(echo "$*" | sed 's/.*refs\\/tags\\/\\([^ ]*\\).*/\\1/')" "$(echo "$*" | sed 's/.*sha=//')" ;;
esac
`,
  "copie/node_modules/.bin/wrangler": `#!/bin/sh
${NOTE}
case "$*" in
  "secret list"*) echo '[{"name":"PASSKEY_SETUP"}]' ;;
  "versions list"*) printf '%s' "$VERSIONS" ;;
  "deployments list"*) printf '%s' "$DEPLOYMENTS" ;;
esac
`,
  // À côté du jeton, rien ne se construit : les fichiers arrivent d'un autre job.
  "copie/scripts/build.mjs": `import { appendFileSync } from "node:fs";
appendFileSync(process.env.JOURNAL, "construction\\n");
`,
  "copie/scripts/live-check.mjs": `import { appendFileSync } from "node:fs";
export const FULL_DAY = "la journée est pleine";
const PROBLEMS = { raté: ["/ : autre contenu"], plein: [FULL_DAY], "raté et plein": [FULL_DAY, "/ : autre contenu"] };
export async function checkLiveSite() {
  appendFileSync(process.env.JOURNAL, "contrôle du site\\n");
  return PROBLEMS[process.env.LIVE] ?? [];
}
`,
  "reseau.mjs": `import dns from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import timers from "node:timers/promises";
const wait = timers.setTimeout;
timers.setTimeout = (ms, value, options) => wait(ms / 1000, value, options);
dns.resolveNs = () => Promise.reject(new Error("aucun réseau ici"));
syncBuiltinESMExports();
globalThis.fetch = async (address) => {
  if (address.endsWith("/api/entrance/challenge")) return new Response(null, { status: Number(process.env.DASHBOARD) });
  if (!address.startsWith("https://api.cloudflare.com/")) throw new Error("réseau : " + address);
  return Response.json({ result: { subdomain: "deja-la" } });
};
`,
};

/**
 * Les valeurs d'une instance d'exemple, à la place des nôtres. Une copie du projet, à moitié renseignée ou
 * réservée à quelques personnes, joue ainsi les mêmes essais que l'original.
 */
const EXAMPLE: [RegExp, string][] = [
  [/^( {2}name: )"[^"]*"/gm, '$1"Coffre"'],
  [/(\blogo: )"[^"]*"/g, '$1"padlock"'],
  [/(\bdomain: )"[^"]*"/g, '$1"coffre.example"'],
  [/(\bcreation: )"[^"]*"/g, '$1"public"'],
  [/(\bcontact: )(?:null|"[^"]*")/g, '$1"abuse@coffre.example"'],
  [/(\bgithubRepo: )(?:null|"[^"]*")/g, '$1"exemple/coffre"'],
  [/(\bimage: )(?:null|"[^"]*")/g, '$1"ghcr.io/exemple/coffre"'],
  [/("account_id": )"[^"]*"/g, `$1"${"0".repeat(32)}"`],
  // Ce qui reste de l'original : un lien vers son dépôt, son domaine dans une route.
  ...MARKS.map((mark): [RegExp, string] => [new RegExp(mark, "g"), "exemple"]),
];
const CONFIGURED = ["src/project/config/instance.ts", "src/project/config/index.ts", "src/project/comparison.ts", "wrangler.jsonc", "wrangler.dashboard.jsonc"];

function write(path: string, text: string, mode = 0o644) {
  mkdirSync(dirname(join(bench, path)), { recursive: true });
  writeFileSync(join(bench, path), text, { mode });
}

const PATH = [join(bench, "bin"), dirname(process.execPath), process.env.PATH].join(":");
const QUIET = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "banc", GIT_AUTHOR_EMAIL: "banc@coffre.example", GIT_COMMITTER_NAME: "banc", GIT_COMMITTER_EMAIL: "banc@coffre.example" };

function git(...args: string[]): string {
  const { status, stdout, stderr } = capture("git", ["-C", copy, ...args], { ...process.env, ...QUIET });
  if (status !== 0) throw new Error(`git ${args.join(" ")} : ${stderr}`);
  return stdout;
}

function commit(title: string) {
  git("commit", "--quiet", "--allow-empty", "--message", title);
  git("push", "--quiet", "origin", "main");
}

const STEPS = ["Run pnpm install --frozen-lockfile", "Run pnpm check", "Run pnpm e2e"].map((name) => ({ name, conclusion: "success" }));
const jobs = (steps: { name: string; conclusion: string }[]) => JSON.stringify({ jobs: [{ name: "check", steps }] });
const CI_RUN = JSON.stringify([{ databaseId: 1, status: "completed", conclusion: "success" }]);

/** Les fichiers à envoyer, tels que le job de construction les rend, puis la liste qu'en a faite la CI. */
const BUILT: Record<string, string> = {
  "client/_headers": "/*\n  X-Frame-Options: DENY\n",
  "client/.well-known/security.txt": "Contact: x\n",
  "client/index.html": "<p>site</p>",
  "dashboard/index.html": "<p>tableau</p>",
  "server/main.mjs": "le service sans Cloudflare",
};
const MANIFEST = JSON.stringify({ "/index.html": "empreinte" });

function deliver() {
  for (const place of ["copie/dist", "ci"]) rmSync(join(bench, place), { recursive: true, force: true });
  for (const [path, text] of Object.entries(BUILT)) write(`copie/dist/${path}`, text);
  const list = Object.entries(BUILT).map(([path, text]) => [path, createHash("sha256").update(text).digest("hex")]);
  write("ci/deployment.json", JSON.stringify(Object.fromEntries(list)));
  for (const place of ["copie/dist", "ci"]) write(`${place}/manifest.json`, MANIFEST);
}

/** Le workflow qui tourne, comme GitHub le nomme à ses étapes. */
const workflowRef = (file: string) => `exemple/coffre/.github/workflows/${file}@refs/heads/main`;

/** Ce que rend un essai : son code, ce qu'il a dit, la page qu'il a écrite, ce qu'ont reçu les faux outils, et l'image demandée. */
function deploy(args: string[] = ["--ci"], changed: Record<string, string> = {}, script = "scripts/deploy.mjs") {
  writeFileSync(journal, "");
  writeFileSync(page, "");
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
    cwd: copy,
    encoding: "utf8",
    // Un script qui attend une approbation l'attendrait une heure : ici, une faute doit se voir tout de suite.
    timeout: 60_000,
    env: {
      ...QUIET,
      PATH,
      HOME: bench,
      LC_ALL: "fr_FR.UTF-8",
      BENCH: bench,
      JOURNAL: journal,
      NODE_OPTIONS: `--import=${join(bench, "reseau.mjs")}`,
      ...(args.length > 0 ? { GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/main", GITHUB_RUN_ID: "99", GITHUB_STEP_SUMMARY: page, GITHUB_WORKFLOW_REF: workflowRef("deploy.yml"), GH_TOKEN: GITHUB } : {}),
      ...(args.includes("--ci") ? { CLOUDFLARE_API_TOKEN: TOKEN } : {}),
      CI_RUN,
      CI_JOBS: jobs(STEPS),
      RUNS: "[7,99]",
      APPROVED: "1",
      DASHBOARD: "200",
      VERSIONS: versions(APPROVED_VERSION, ["plus-ancienne", "2025-12-01T10:00:00Z"]),
      DEPLOYMENTS: deployments("nouvelle", "approuvee", "plus-ancienne"),
      ...changed,
    },
  });
  const calls = readFileSync(journal, "utf8").split("\n").filter(Boolean);
  const images = calls.filter((call) => call.includes("/dispatches"));
  return { status, said: stdout + stderr, page: readFileSync(page, "utf8"), calls, images, sent: calls.filter((call) => /^wrangler (?:deploy|r2|secret put)/.test(call)) };
}

const tagsOnGithub = (pattern = "*") => capture("git", ["-C", origin, "tag", "--list", pattern]).stdout.split("\n").filter(Boolean);
const published = () => tagsOnGithub("deploy-*");

/** Pose une étiquette sur GitHub sans passer par une mise en ligne, comme peut le faire qui a le droit de pousser. */
function forge(tag: string, target = "HEAD") {
  git("tag", tag, target);
  git("push", "--quiet", "origin", `refs/tags/${tag}`);
}

/** Les versions que garde Cloudflare : celle qu'on vient d'envoyer, puis celles d'avant. */
const versions = (...before: [id: string, date: string][]) => JSON.stringify([["nouvelle", new Date().toISOString()], ...before].map(([id, date]) => ({ id, metadata: { created_on: date } })));
/** Celles qui ont servi. */
const deployments = (...ids: string[]) => JSON.stringify(ids.map((id) => ({ versions: [{ version_id: id, percentage: 100 }] })));
/** L'étiquette du banc dit « 1er janvier 2026, 0 h 00 » : la version approuvée était en ligne juste avant. */
const APPROVED_VERSION: [string, string] = ["approuvee", "2025-12-31T23:58:12.345678Z"];

beforeAll(() => {
  const needed = ["scripts", "src/project", "src/shared", "src/dashboard/protocol.ts", "src/dashboard/setup-link.ts", "wrangler.jsonc", "wrangler.dashboard.jsonc", "r2-lifecycle.json", "package.json", ".gitignore"];
  for (const path of needed) cpSync(join(root, path), join(copy, path), { recursive: true });
  for (const path of CONFIGURED) write(`copie/${path}`, EXAMPLE.reduce((text, [ours, theirs]) => text.replace(ours, theirs), readFileSync(join(root, path), "utf8")));
  for (const [path, text] of Object.entries(TOOLS)) write(path, text, /bin\//.test(path) ? 0o755 : 0o644);
  capture("git", ["init", "--quiet", "--bare", "--initial-branch", "main", origin]);
  git("init", "--quiet", "--initial-branch", "main");
  git("add", "--all");
  git("commit", "--quiet", "--message", "La version en ligne");
  git("remote", "add", "origin", origin);
  git("push", "--quiet", "origin", "main");
});
afterAll(() => rmSync(bench, { recursive: true, force: true }));

beforeEach(() => {
  rmSync(join(bench, "lance"), { force: true });
  deliver();
  for (const tag of tagsOnGithub()) capture("git", ["-C", origin, "tag", "--delete", tag]);
  for (const tag of git("tag", "--list").split("\n").filter(Boolean)) git("tag", "--delete", tag);
  // La dernière mise en ligne, approuvée, puis une nouveauté.
  forge("deploy-20260101-0000");
  commit("La nouveauté");
});

/** Ce qui arrête tout, avant l'approbation comme après : rien n'est jamais demandé pour rien. */
const REFUSED: [string, Record<string, string>, string][] = [
  ["hors de GitHub", { GITHUB_ACTIONS: "" }, "ne servent que dans le workflow"],
  ["si personne n'a approuvé la dernière étiquette : elle cacherait des commits", { APPROVED: "0" }, "aucune mise en ligne approuvée n'a posé l'étiquette"],
  ["si la CI est rouge", { CI_RUN: JSON.stringify([{ databaseId: 1, status: "completed", conclusion: "failure" }]) }, "n'est pas verte"],
  ["si la CI tourne encore", { CI_RUN: JSON.stringify([{ databaseId: 1, status: "in_progress", conclusion: null }]) }, "n'est pas verte"],
  ["si la CI n'a pas tourné", { CI_RUN: "[]" }, "n'a pas tourné"],
  ["si la CI est verte sans avoir joué les tests", { CI_JOBS: jobs(STEPS.slice(0, 1)) }, "verte sans avoir joué : Run pnpm check, Run pnpm e2e"],
  ["si la CI est verte en ayant sauté le parcours", { CI_JOBS: jobs([...STEPS.slice(0, 2), { name: "Run pnpm e2e", conclusion: "skipped" }]) }, "verte sans avoir joué : Run pnpm e2e"],
];

describe("avant l'approbation", () => {
  it("montre chaque commit depuis la dernière mise en ligne, et les fichiers à relire", () => {
    write("copie/src/shared/protocol.ts", "export {};\n");
    git("add", "--all");
    commit("Change l'adresse de l'API");
    const { status, said, page: shown, sent } = deploy(["--summary"]);
    expect(status, said).toBe(0);
    expect(sent).toEqual([]);
    const head = git("rev-parse", "HEAD");
    expect(shown).toContain(`Approuver, c'est lancer \`${head.slice(0, 7)}\``);
    expect(shown).toMatch(/Depuis deploy-20260101-0000 :\n\n {4}[0-9a-f]{7} Change l'adresse de l'API\n {4}[0-9a-f]{7} La nouveauté\n\n {4}1 file changed/);
    expect(shown).toContain("À relire avant d'approuver.\n\ncœur sensible :\n\n    src/shared/protocol.ts");
    expect(shown).toContain(`/compare/deploy-20260101-0000...${head})`);
    expect(shown).toContain("elle a joué tous les tests");
    git("reset", "--quiet", "--hard", "HEAD~1");
    git("push", "--quiet", "--force", "origin", "main");
  });

  it("dit que la même version partira aussi comme image Docker, sauf pour le lien d'une passkey, qui n'en publie pas", () => {
    const sentence = "la même version part aussi comme image Docker, `ghcr.io/exemple/coffre`, que d'autres installent chez eux";
    expect(deploy(["--summary"]).page).toContain(sentence);
    const passkey = deploy(["--summary"], { GITHUB_WORKFLOW_REF: workflowRef("passkey.yml") });
    expect(passkey.status, passkey.said).toBe(0);
    expect(passkey.page).not.toContain("Docker");
  });

  it("ne laisse aucun titre de commit fermer la liste, en cacher un autre ou se faire passer pour du texte", () => {
    commit("Range\r```\r\r<details><summary>Rien d'autre</summary>\u202E");
    const shown = deploy(["--summary"]).page;
    const lines = shown.split(/[\r\n]/);
    expect(lines.filter((line) => /```|<details>/.test(line))).toEqual([expect.stringMatching(/^ {4}[0-9a-f]{7} Range/)]);
    expect(shown).not.toMatch(/[^\P{C}\n]/u);
  });

  it.each(REFUSED.slice(1))("s'arrête sans rien demander %s, et la page dit pourquoi", (_, changed, reason) => {
    const { status, page: shown } = deploy(["--summary"], changed);
    expect(status).toBe(1);
    expect(shown).toMatch(/\*\*Rien ne partira :\*\*\n\n {4}/);
    expect(shown).toContain(reason);
  });

  it("s'arrête quand main ne descend plus de la dernière mise en ligne : la page dirait « rien de nouveau »", () => {
    forge("deploy-20260202-0000");
    const ahead = git("rev-parse", "HEAD");
    git("reset", "--quiet", "--hard", "HEAD~1");
    git("push", "--quiet", "--force", "origin", "main");
    try {
      for (const mode of ["--summary", "--ci"]) expect(deploy([mode])).toMatchObject({ status: 1, sent: [], said: expect.stringContaining("main ne descend pas de deploy-20260202-0000") });
    } finally {
      git("reset", "--quiet", "--hard", ahead);
      git("push", "--quiet", "origin", "main");
    }
  });

  it("ne tient pas pour approuvée une étiquette neuve, sur la foi de l'approbation qu'on va donner ou qu'on vient de donner", () => {
    // Quelqu'un pose l'étiquette sur le dernier commit : la page dirait « rien de nouveau ».
    forge("deploy-20260202-0000");
    for (const mode of ["--summary", "--ci"]) expect(deploy([mode], { RUNS: "[99]" })).toMatchObject({ status: 1, sent: [], said: expect.stringContaining("n'a posé l'étiquette deploy-20260202-0000") });
  });

  it("nomme l'étiquette que personne n'a approuvée, au lieu d'accuser main d'avoir reculé, quand elle est posée ailleurs", () => {
    forge("deploy-20260202-0000", git("commit-tree", "HEAD^{tree}", "-m", "Un commit d'ailleurs"));
    expect(deploy(["--summary"], { RUNS: "[99]" })).toMatchObject({ status: 1, page: expect.stringContaining("n'a posé l'étiquette deploy-20260202-0000") });
  });

  it.each([
    ["dont seule la fin a la bonne forme : le début s'écrirait sur la page", "x<details>/deploy-20260202-0000"],
    ["qui a la bonne forme, puis autre chose", "deploy-20260202-0000refs/tags/<details>"],
    ["qui a la bonne forme jusqu'à un caractère invisible, qu'une expression rationnelle prend pour une fin de ligne", "deploy-20260202-0000\u2029<details>"],
    ["datée de l'avenir : elle passerait longtemps pour la dernière", "deploy-20991231-2359"],
  ])("ne tient aucun compte d'une étiquette %s", (_, tag) => {
    // Sur le commit qui attend : la page dirait « rien de nouveau ».
    forge(tag);
    const { status, page: shown } = deploy(["--summary"]);
    expect(status, shown).toBe(0);
    expect(shown).toMatch(/Depuis deploy-20260101-0000 :\n\n {4}[0-9a-f]{7} La nouveauté\n/);
    expect(shown).not.toContain("details");
  });
});

describe("après l'approbation", () => {
  it("envoie la configuration nommée, contrôle le site, pose l'étiquette, demande l'image Docker, puis envoie le tableau", () => {
    const { status, said, calls, images, sent } = deploy();
    expect(said).toContain("La nouveauté");
    expect(status, said).toBe(0);
    expect(sent.map((call) => call.replace(/ \[.*/, ""))).toEqual([
      "wrangler r2 bucket lifecycle set secret-share-blobs --file r2-lifecycle.json --jurisdiction eu --force",
      "wrangler deploy --config wrangler.jsonc",
      "wrangler deploy --config wrangler.dashboard.jsonc",
    ]);
    const [site = "", dashboard = ""] = sent.slice(1);
    expect(calls.indexOf("contrôle du site")).toBeGreaterThan(calls.indexOf(site));
    expect(calls.findIndex((call) => call.includes("/git/refs"))).toBeGreaterThan(calls.indexOf("contrôle du site"));
    // À un lancement à part, que l'événement « publish-image » démarre : celui-ci garde l'approbation, et rien de plus ne s'y refait.
    expect(images.map((call) => call.replace(/ \[.*/, ""))).toEqual(["gh api repos/exemple/coffre/dispatches --raw-field event_type=publish-image"]);
    expect(said).toContain("https://github.com/exemple/coffre/actions/workflows/image.yml");
    expect(calls.indexOf(images[0] ?? "")).toBeGreaterThan(calls.findIndex((call) => call.includes("/git/refs")));
    expect(calls.indexOf(dashboard)).toBeGreaterThan(calls.indexOf(images[0] ?? ""));
    expect(published()).toHaveLength(2);
  });

  it("n'échoue pas quand seule l'image ne peut pas partir : le site est en ligne, et la page dit où la lancer", () => {
    const { status, said, sent } = deploy(["--ci"], { NO_IMAGE: "oui" });
    expect(status, said).toBe(0);
    expect(said).toMatch(/^::warning::.*https:\/\/github\.com\/exemple\/coffre\/actions\/workflows\/image\.yml.*$/m);
    expect(said).toContain("HTTP 502");
    expect(sent.at(-1)).toContain("wrangler deploy --config wrangler.dashboard.jsonc");
  });

  it("ne demande aucune image chez qui n'en publie pas", () => {
    const config = "copie/src/project/config/index.ts";
    write(config, readFileSync(join(bench, config), "utf8").replace('image: "ghcr.io/exemple/coffre"', "image: null"));
    git("add", "--all");
    commit("N'en publie aucune");
    try {
      const { status, said, images } = deploy();
      expect(status, said).toBe(0);
      expect({ images, warned: said.includes("Docker") }).toEqual({ images: [], warned: false });
    } finally {
      git("reset", "--quiet", "--hard", "HEAD~1");
      git("push", "--quiet", "--force", "origin", "main");
    }
  });

  it("ne donne le jeton Cloudflare qu'à wrangler, celui de GitHub qu'à gh, n'en montre aucun, et ne construit rien à côté", () => {
    const { said, calls } = deploy();
    const tools = calls.filter((call) => /^(?:gh|wrangler) /.test(call));
    expect(tools.length).toBeGreaterThan(6);
    for (const call of tools) {
      const wrangler = call.startsWith("wrangler ");
      // wrangler lit aussi un fichier .env, où une ligne enverrait le jeton ailleurs : l'adresse est donnée avec lui.
      expect(call).toContain(wrangler ? `[cloudflare:${TOKEN}] [github:non] [vers:https://api.cloudflare.com/client/v4]` : `[cloudflare:non] [github:${GITHUB}] [vers:]`);
    }
    for (const token of [TOKEN, GITHUB]) expect(said).not.toContain(token);
    expect(calls).not.toContain("construction");
  });

  it.each([...REFUSED, ["sans jeton", { CLOUDFLARE_API_TOKEN: "" }, "jeton absent"] as const])("refuse, sans rien envoyer, %s", (_, changed, reason) => {
    const { status, said, images, sent } = deploy(["--ci"], changed);
    expect(said).toContain(reason);
    expect({ status, images, sent, tags: published() }).toEqual({ status: 1, images: [], sent: [], tags: ["deploy-20260101-0000"] });
  });

  it.each([
    ["changé", "client/index.html", () => write("copie/dist/client/index.html", "<p>autre</p>")],
    ["en trop, même caché", "client/.assetsignore", () => write("copie/dist/client/.assetsignore", "index.html")],
    ["d'en-têtes assouplis", "client/_headers", () => write("copie/dist/client/_headers", "/*\n")],
    ["manquant", "dashboard/index.html", () => rmSync(join(copy, "dist/dashboard/index.html"))],
    ["du service sans Cloudflare, que la même machine a construit", "server/main.mjs", () => write("copie/dist/server/main.mjs", "piégé")],
    ["que suivra le contrôle en ligne", "manifest.json", () => write("copie/dist/manifest.json", "{}")],
  ])("refuse un fichier que la CI n'a pas construit ainsi : %s (%s)", (_, file, tamper) => {
    tamper();
    const { status, said, sent } = deploy();
    expect(said).toContain(`diffèrent de ceux de la CI : ${file}\n`);
    expect({ status, sent }).toEqual({ status: 1, sent: [] });
  });

  it("refuse si main a avancé depuis l'approbation, ou si le dossier n'est pas propre", () => {
    const approved = git("rev-parse", "HEAD");
    commit("Après l'approbation");
    git("checkout", "--quiet", "--detach", approved);
    // Une étiquette qui porte le nom de la branche passe devant elle, pour qui ne donne pas le nom entier.
    git("tag", "origin/main", approved);
    try {
      expect(deploy()).toMatchObject({ status: 1, sent: [], said: expect.stringContaining("main a avancé depuis le lancement") });
    } finally {
      git("tag", "--delete", "origin/main");
      git("checkout", "--quiet", "main");
    }
    write("copie/oubli.txt", "x");
    try {
      expect(deploy()).toMatchObject({ status: 1, sent: [], said: expect.stringContaining("ne sont pas commités") });
    } finally {
      rmSync(join(copy, "oubli.txt"));
    }
  });

  const rollbacks = (calls: string[]) => calls.filter((call) => call.startsWith("wrangler rollback")).map((call) => call.replace(/ --message.*(?= --yes)/, "").replace(/ \[.*/, ""));

  it.each(["raté", "raté et plein"])("revient à la version approuvée si le site ne passe pas le contrôle (%s), sans étiquette, ni image, ni tableau", (live) => {
    const { status, said, calls, images } = deploy(["--ci"], { LIVE: live });
    expect({ status, images }).toEqual({ status: 1, images: [] });
    expect(said).toContain("celle de deploy-20260101-0000, est de nouveau en ligne");
    expect(rollbacks(calls)).toEqual(["wrangler rollback approuvee --yes --config wrangler.jsonc"]);
    expect(calls.filter((call) => call.includes("wrangler.dashboard.jsonc"))).toEqual([]);
    expect(published()).toEqual(["deploy-20260101-0000"]);
  });

  it("revient à la version approuvée, et non à celle que quelqu'un a mise en ligne depuis", () => {
    const { calls } = deploy(["--ci"], { LIVE: "raté", VERSIONS: versions(["inconnue", "2026-01-05T03:00:00Z"], APPROVED_VERSION), DEPLOYMENTS: deployments("nouvelle", "inconnue", "approuvee") });
    expect(rollbacks(calls)).toEqual(["wrangler rollback approuvee --yes --config wrangler.jsonc"]);
  });

  it("n'y préfère pas une version envoyée pendant le contrôle, sans avoir jamais servi", () => {
    const { calls } = deploy(["--ci"], { LIVE: "raté", VERSIONS: versions(["jamais-servie", "2026-01-01T00:00:30Z"], APPROVED_VERSION) });
    expect(rollbacks(calls)).toEqual(["wrangler rollback approuvee --yes --config wrangler.jsonc"]);
  });

  it("la retrouve après plusieurs échecs, quand seuls les retours en arrière la montrent encore", () => {
    const failed = Array.from({ length: 5 }, (_, index): [string, string] => [`ratée-${index}`, `2026-02-0${index + 1}T10:00:00Z`]);
    const served = deployments("nouvelle", ...failed.toReversed().flatMap(([id]) => ["approuvee", id]).slice(0, 9));
    expect(rollbacks(deploy(["--ci"], { LIVE: "raté", VERSIONS: versions(...failed, APPROVED_VERSION), DEPLOYMENTS: served }).calls)).toEqual(["wrangler rollback approuvee --yes --config wrangler.jsonc"]);
  });

  it("y revient aussi quand wrangler ajoute une ligne à sa réponse, pour annoncer une version de lui-même", () => {
    const { calls } = deploy(["--ci"], { LIVE: "raté", VERSIONS: `There is a newer version of Wrangler available (current: 4.1.0, latest: 4.2.0).\n${versions(APPROVED_VERSION)}\n` });
    expect(rollbacks(calls)).toEqual(["wrangler rollback approuvee --yes --config wrangler.jsonc"]);
  });

  it.each([
    ["Cloudflare ne montre plus la version approuvée", versions(["inconnue", "2026-01-05T03:00:00Z"])],
    ["Cloudflare ne répond pas", ""],
    ["wrangler répond autre chose", '[{"id":"sans date"}]'],
    ["sa réponse est coupée", versions(APPROVED_VERSION).slice(0, -9)],
  ])("ne revient à rien quand %s, et le dit", (_, answer) => {
    const { status, said, calls } = deploy(["--ci"], { LIVE: "raté", VERSIONS: answer });
    expect(status).toBe(1);
    expect(rollbacks(calls)).toEqual([]);
    expect(said).toContain("Le site reste en ligne tel quel");
  });

  it("garde la version neuve quand seul le plafond du jour empêche d'essayer un secret : n'importe qui peut l'atteindre", () => {
    const { status, said, calls } = deploy(["--ci"], { LIVE: "plein" });
    expect(status, said).toBe(0);
    expect(rollbacks(calls)).toEqual([]);
    expect(calls.filter((call) => call === "contrôle du site")).toHaveLength(1);
    expect(said).toContain("la journée est pleine");
    expect(said).not.toContain("s'ouvrent une fois");
    expect(published()).toHaveLength(2);
  });
});

describe("depuis un poste", () => {
  it("ne fait que lancer le workflow : l'approbation revient à une personne", () => {
    const { status, said, calls, sent } = deploy([]);
    expect(status, said).toBe(0);
    expect(said).toContain("https://github.example/9");
    expect(sent).toEqual([]);
    expect(calls.filter((call) => call.startsWith("gh workflow run deploy.yml "))).toHaveLength(1);
    // Rien qui écrive ailleurs, et surtout pas sur l'adresse où une approbation se donne.
    expect(calls.filter((call) => /pending_deployments|--method|-X |--input|git\/refs/.test(call))).toEqual([]);
  });

  it("fait approuver le lien de passkey qu'on a demandé, et non celui qu'un autre vient de lancer", () => {
    const { status, said, calls } = deploy([], {}, "scripts/passkey.mjs");
    expect(status, said).toBe(0);
    const [, setting = ""] = /setting=(\S+)/.exec(calls.join("\n")) ?? [];
    expect(setting).toMatch(/^[\w-]{43}\.\d{13}$/);
    // L'adresse à approuver, et ce que son titre doit porter : la personne compare les deux.
    expect(said).toContain("https://github.example/9\n");
    expect(said).not.toContain("https://github.example/autre");
    expect(said).toContain(`\n  ${setting}\n`);
    expect(said).toMatch(/#passkey\.[\w-]{43}\n/);
  });

  it("ne donne pas de lien si le tableau ne reconnaît pas le code : un autre réglage a pu passer à sa place", () => {
    const { status, said } = deploy([], { DASHBOARD: "404" }, "scripts/passkey.mjs");
    expect(status).toBe(1);
    expect(said).toContain("ne reconnaît pas ce code");
    expect(said).not.toContain("#passkey.");
  });
});
