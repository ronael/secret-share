/**
 * Les hooks git, tels que `pnpm hooks` les installe, joués par un vrai `git push` dans un dépôt jetable. Le leur se
 * partage entre tous les dossiers de travail, et git dit alors au hook, par GIT_DIR, où est le vrai dépôt : tout ce
 * que lance `pnpm check`, tests compris, y écrirait.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const bench = realpathSync(mkdtempSync(join(tmpdir(), "hooks-")));
const [clone, linked] = [join(bench, "clone"), join(bench, "autre dossier")];

const ENV = {
  PATH: [join(bench, "bin"), dirname(process.execPath), process.env.PATH].join(":"),
  HOME: bench,
  // Et non LC_ALL : là où `sh` est bash, il se plaindrait d'une langue que la machine n'a pas.
  LANG: "fr_FR.UTF-8",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "exemple",
  GIT_AUTHOR_EMAIL: "exemple@coffre.example",
  GIT_COMMITTER_NAME: "exemple",
  GIT_COMMITTER_EMAIL: "exemple@coffre.example",
};

const git = (folder: string, ...args: string[]) => capture("git", ["-C", folder, ...args], ENV);

/** Une modification commitée dans ce dossier, puis poussée ; rend ce qu'a dit git, et ce que `pnpm check` a trouvé autour de lui. */
function push(folder: string, name: string) {
  rmSync(join(bench, "autour"), { force: true });
  writeFileSync(join(folder, "LISEZMOI.md"), `${name}\n`);
  git(folder, "add", "--all");
  const committed = git(folder, "commit", "--quiet", "--message", `Dit comment lancer le site (${name})\n\nPour cet essai.`);
  const pushed = git(folder, "push", "--quiet", "origin", `HEAD:refs/heads/${name}`);
  return { committed, pushed, around: readFileSync(join(bench, "autour"), "utf8") };
}

beforeAll(() => {
  // À la place de `pnpm check` : un test qui se fait un dépôt à lui, comme en font les nôtres.
  mkdirSync(join(bench, "bin"));
  writeFileSync(join(bench, "bin/corepack"), `#!/bin/sh\necho "$* [\${GIT_DIR:-aucun}] [\${GIT_INDEX_FILE:-aucun}]" > "${bench}/autour"\nmkdir -p "${bench}/essai" && cd "${bench}/essai" && git init --quiet --bare .\n`, { mode: 0o755 });
  capture("git", ["init", "--quiet", "--bare", "--initial-branch", "main", join(bench, "origine.git")], ENV);
  for (const path of [".githooks", ".nvmrc", ...["hooks", "cloudflare", "language", "review-commits"].map((name) => `scripts/${name}.mjs`)]) cpSync(join(root, path), join(clone, path), { recursive: true });
  git(clone, "init", "--quiet", "--initial-branch", "main");
  git(clone, "add", "--all");
  git(clone, "commit", "--quiet", "--message", "Commence");
  git(clone, "remote", "add", "origin", join(bench, "origine.git"));
  git(clone, "push", "--quiet", "origin", "main");
  git(clone, "fetch", "--quiet", "origin");
  const { status, stderr } = capture(process.execPath, [join(clone, "scripts/hooks.mjs")], ENV);
  if (status !== 0) throw new Error(stderr);
  git(clone, "worktree", "add", "--quiet", linked, "-b", "ailleurs");
  git(clone, "switch", "--quiet", "--create", "ici");
});
afterAll(() => rmSync(bench, { recursive: true, force: true }));

describe("hooks installés", () => {
  it.each([["le dossier du clone", () => clone, "ici"], ["un second dossier de travail", () => linked, "ailleurs"]])("ne disent pas à `pnpm check` où est le vrai dépôt, depuis %s", (_, folder, name) => {
    const { committed, pushed, around } = push(folder(), name);
    expect([committed, pushed].map(({ status, stderr }) => ({ status, stderr }))).toEqual([{ status: 0, stderr: "" }, { status: 0, stderr: "" }]);
    expect(around).toBe("pnpm check [aucun] [aucun]\n");
    // Un dépôt d'essai nu, créé pendant le contrôle, rendait sinon nu le vrai : plus aucune commande n'y marchait.
    expect(git(clone, "config", "core.bare").stdout).toBe("false");
    expect(git(folder(), "status", "--short").stdout).toBe("");
  });

  it("laissent commiter avec un nvm qui n'a pas le Node demandé : celui du terminal sert alors", () => {
    mkdirSync(join(bench, ".nvm/versions/node/v20.19.0/bin"), { recursive: true });
    onTestFinished(() => rmSync(join(bench, ".nvm"), { recursive: true }));
    expect(git(clone, "commit", "--quiet", "--allow-empty", "--message", "Dit comment lancer le site\n\nPour cet essai.")).toMatchObject({ status: 0, stderr: "" });
  });

  it("disent de récupérer d'abord, et non de défaire un commit, quand GitHub en a un de plus", () => {
    const other = join(bench, "autre clone");
    capture("git", ["clone", "--quiet", join(bench, "origine.git"), other], ENV);
    git(other, "commit", "--quiet", "--allow-empty", "--message", "Un commit venu d'ailleurs");
    git(other, "push", "--quiet", "origin", "main");
    const { status, stderr } = capture("git", ["-C", clone, "push", "origin", "HEAD:refs/heads/main"], { ...ENV, OWNER_APPROVED: "oui" });
    expect(status).toBe(1);
    expect(stderr).toContain("git fetch");
    expect(stderr).not.toContain("git revert");
  });

  it("refusent un commit que la relecture refuse, d'où qu'il vienne", () => {
    for (const folder of [clone, linked]) expect(git(folder, "commit", "--quiet", "--allow-empty", "--message", "wip")).toMatchObject({ status: 1, stderr: expect.stringContaining("« wip »") });
  });
});
