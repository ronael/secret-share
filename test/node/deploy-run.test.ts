/**
 * La mise en ligne, jouée pour de vrai dans une copie jetable : le vrai script, un vrai dépôt git, mais un
 * faux GitHub, un faux wrangler, et aucun réseau. Rien ne part, et aucun vrai jeton n'est lu. Chaque essai
 * dit ce qui doit l'arrêter, et ce qui ne doit alors pas être parti.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const bench = mkdtempSync(join(tmpdir(), "mise-en-ligne-"));
const copy = join(bench, "copie");
const origin = join(bench, "origine.git");
const journal = join(bench, "journal");
const TOKEN = "jeton-cloudflare-d-essai";
const GITHUB = "jeton-github-d-essai";

/** Note l'appel, et qui reçoit quel jeton : seulement wrangler celui de Cloudflare, seulement gh celui de GitHub. */
const NOTE = `echo "$(basename "$0") $* [cloudflare:\${CLOUDFLARE_API_TOKEN:-non}] [github:\${GH_TOKEN:-non}]" >> "$JOURNAL"`;

const TOOLS = {
  "bin/gh": `#!/bin/sh
${NOTE}
case "$*" in
  "run list"*"--workflow ci.yml"*) printf '%s' "$CI_RUN" ;;
  "run list"*) [ -e "$BENCH/lance" ] && echo '[{"databaseId":9,"url":"https://github.example/9"}]' || echo '[]' ;;
  "run view"*) printf '%s' "$CI_JOBS" ;;
  "run download"*) while [ $# -gt 0 ]; do [ "$1" = --dir ] && cp "$BENCH"/ci/*.json "$2"; shift; done ;;
  "workflow run"*) touch "$BENCH/lance" ;;
  "api "*"/approvals"*) echo "$APPROVED" ;;
  "api "*"/runs?head_sha="*) echo '[7]' ;;
  "api "*"/git/refs"*) git -C "$BENCH/origine.git" tag "$(echo "$*" | sed 's/.*refs\\/tags\\/\\([^ ]*\\).*/\\1/')" "$(echo "$*" | sed 's/.*sha=//')" ;;
esac
`,
  // Aucune signature ici : les étiquettes d'avant GitHub ont leur essai dans workflows.test.ts.
  "bin/gpg": "#!/bin/sh\nexit 1\n",
  "copie/node_modules/.bin/wrangler": `#!/bin/sh
${NOTE}
case "$*" in "secret list"*) echo '[{"name":"PASSKEY_SETUP"}]' ;; esac
`,
  // La vraie construction a ses tests ; ici, seules comptent les listes qu'elle rend.
  "copie/scripts/build.mjs": `import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("dist", { recursive: true });
for (const name of ["manifest", "dashboard-manifest", "cli-manifest"]) writeFileSync(\`dist/\${name}.json\`, JSON.stringify({ "/page": name }));
`,
  "copie/scripts/live-check.mjs": `import { appendFileSync } from "node:fs";
export async function checkLiveSite() {
  appendFileSync(process.env.JOURNAL, "contrôle du site\\n");
  return process.env.LIVE === "raté" ? ["/ : autre contenu"] : [];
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
  if (!address.startsWith("https://api.cloudflare.com/")) throw new Error("réseau : " + address);
  return Response.json({ result: { subdomain: "deja-la" } });
};
`,
};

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

/** Ce que rend un essai : son code, ce qu'il a dit, et ce qu'ont reçu les faux outils. */
function deploy(args: string[] = ["--ci"], changed: Record<string, string> = {}) {
  writeFileSync(journal, "");
  const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/deploy.mjs", ...args], {
    cwd: copy,
    encoding: "utf8",
    env: {
      ...QUIET,
      PATH,
      HOME: bench,
      LC_ALL: "fr_FR.UTF-8",
      BENCH: bench,
      JOURNAL: journal,
      NODE_OPTIONS: `--import=${join(bench, "reseau.mjs")}`,
      ...(args.includes("--ci") ? { GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/main", CLOUDFLARE_API_TOKEN: TOKEN, GH_TOKEN: GITHUB } : {}),
      CI_RUN,
      CI_JOBS: jobs(STEPS),
      APPROVED: "1",
      ...changed,
    },
  });
  const calls = readFileSync(journal, "utf8").split("\n").filter(Boolean);
  return { status, said: stdout + stderr, calls, sent: calls.filter((call) => /^wrangler (?:deploy|r2|secret put)/.test(call)) };
}

const published = () => capture("git", ["-C", origin, "tag", "--list", "deploy-*"]).stdout.split("\n").filter(Boolean);

beforeAll(() => {
  const needed = ["scripts", "src/project", "src/shared", "src/dashboard/protocol.ts", "src/dashboard/setup-link.ts", "wrangler.jsonc", "wrangler.dashboard.jsonc", "r2-lifecycle.json", "package.json", ".gitignore"];
  for (const path of needed) cpSync(join(root, path), join(copy, path), { recursive: true });
  for (const [path, text] of Object.entries(TOOLS)) write(path, text, /bin\//.test(path) ? 0o755 : 0o644);
  capture("git", ["init", "--quiet", "--bare", "--initial-branch", "main", origin]);
  git("init", "--quiet", "--initial-branch", "main");
  git("add", "--all");
  git("commit", "--quiet", "--message", "La version en ligne");
  // Le dépôt d'origine, sinon le script prendrait nos réglages pour ceux qu'une copie a oublié de changer.
  git("remote", "add", "origin", origin);
  git("push", "--quiet", "origin", "main");
});
afterAll(() => rmSync(bench, { recursive: true, force: true }));

beforeEach(() => {
  rmSync(join(bench, "lance"), { force: true });
  for (const name of ["manifest", "dashboard-manifest", "cli-manifest"]) write(`ci/${name}.json`, JSON.stringify({ "/page": name }));
  for (const tag of published()) capture("git", ["-C", origin, "tag", "--delete", tag]);
  for (const tag of git("tag", "--list").split("\n").filter(Boolean)) git("tag", "--delete", tag);
  // La dernière mise en ligne, approuvée, puis une nouveauté.
  git("tag", "deploy-20260101-0000");
  git("push", "--quiet", "origin", "deploy-20260101-0000");
  commit("La nouveauté");
});

describe("mise en ligne", () => {
  it("envoie la configuration nommée, contrôle le site, pose l'étiquette, puis envoie le tableau", () => {
    const { status, said, calls, sent } = deploy();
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
    expect(calls.indexOf(dashboard)).toBeGreaterThan(calls.findIndex((call) => call.includes("/git/refs")));
    expect(published()).toHaveLength(2);
  });

  it("ne donne le jeton Cloudflare qu'à wrangler, celui de GitHub qu'à gh, et n'en montre aucun", () => {
    const { said, calls } = deploy();
    const tools = calls.filter((call) => /^(?:gh|wrangler) /.test(call));
    expect(tools.length).toBeGreaterThan(6);
    for (const call of tools) {
      const wrangler = call.startsWith("wrangler ");
      expect(call).toContain(wrangler ? `[cloudflare:${TOKEN}] [github:non]` : `[cloudflare:non] [github:${GITHUB}]`);
    }
    for (const token of [TOKEN, GITHUB]) expect(said).not.toContain(token);
  });

  it.each([
    ["hors de GitHub", { GITHUB_ACTIONS: "" }, "ne sert que dans le workflow"],
    ["sans jeton", { CLOUDFLARE_API_TOKEN: "" }, "jeton absent"],
    ["si la dernière étiquette n'a été ni approuvée ni signée : elle cacherait des commits", { APPROVED: "0" }, "Quelqu'un d'autre l'a posée"],
    ["si la CI est rouge", { CI_RUN: JSON.stringify([{ databaseId: 1, status: "completed", conclusion: "failure" }]) }, "n'est pas verte"],
    ["si la CI n'a pas tourné", { CI_RUN: "[]" }, "n'a pas tourné"],
    ["si la CI est verte sans avoir joué les tests", { CI_JOBS: jobs(STEPS.slice(0, 1)) }, "verte sans avoir joué : Run pnpm check, Run pnpm e2e"],
    ["si la CI est verte en ayant sauté le parcours", { CI_JOBS: jobs([...STEPS.slice(0, 2), { name: "Run pnpm e2e", conclusion: "skipped" }]) }, "verte sans avoir joué : Run pnpm e2e"],
  ])("refuse, sans rien envoyer, %s", (_, changed, reason) => {
    const { status, said, sent } = deploy(["--ci"], changed);
    expect(said).toContain(reason);
    expect({ status, sent, tags: published() }).toEqual({ status: 1, sent: [], tags: ["deploy-20260101-0000"] });
  });

  it.each(["manifest", "dashboard-manifest"])("refuse des fichiers que la CI n'a pas construits (%s)", (name) => {
    write(`ci/${name}.json`, JSON.stringify({ "/page": "autre" }));
    const { status, said, sent } = deploy();
    expect(said).toContain(`diffèrent de ceux de la CI (${name}.json)`);
    expect({ status, sent }).toEqual({ status: 1, sent: [] });
  });

  it("refuse si main a avancé depuis l'approbation, ou si le dossier n'est pas propre", () => {
    const approved = git("rev-parse", "HEAD");
    commit("Après l'approbation");
    git("checkout", "--quiet", "--detach", approved);
    try {
      expect(deploy()).toMatchObject({ status: 1, sent: [], said: expect.stringContaining("main a avancé depuis le lancement") });
    } finally {
      git("checkout", "--quiet", "main");
    }
    write("copie/oubli.txt", "x");
    try {
      expect(deploy()).toMatchObject({ status: 1, sent: [], said: expect.stringContaining("ne sont pas commités") });
    } finally {
      rmSync(join(copy, "oubli.txt"));
    }
  });

  it("revient à la version d'avant si le site ne passe pas le contrôle, sans étiquette ni tableau", () => {
    const { status, said, calls } = deploy(["--ci"], { LIVE: "raté" });
    expect(status).toBe(1);
    expect(said).toContain("est de nouveau en ligne");
    expect(calls.filter((call) => call.startsWith("wrangler rollback"))).toHaveLength(1);
    expect(calls.filter((call) => call.includes("wrangler.dashboard.jsonc"))).toEqual([]);
    expect(published()).toEqual(["deploy-20260101-0000"]);
  });

  it("ne fait, depuis un poste, que lancer le workflow : l'approbation revient à une personne", () => {
    const { status, said, calls, sent } = deploy([]);
    expect(status, said).toBe(0);
    expect(said).toContain("https://github.example/9");
    expect(sent).toEqual([]);
    expect(calls.filter((call) => call.startsWith("gh workflow run deploy.yml "))).toHaveLength(1);
    // Rien qui écrive ailleurs, et surtout pas sur l'adresse où une approbation se donne.
    expect(calls.filter((call) => /pending_deployments|--method|-X |--input|git\/refs/.test(call))).toEqual([]);
  });
});
