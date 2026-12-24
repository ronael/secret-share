/**
 * La première relecture des commits, essayée sur un vrai dépôt jetable : chaque règle est prouvée par
 * la faute qu'elle refuse. Les hooks git et la CI lancent ce même script (`pnpm hooks`, ci.yml).
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "relecture-"));
const WHY = "Sans cela, un lien coupé comptait un essai.";
const NOBODY = "0".repeat(40);

/** Un environnement à part : ni l'identité, ni les réglages git, ni la langue de ce poste. */
const ENV = {
  PATH: process.env.PATH ?? "",
  LC_ALL: "fr_FR.UTF-8",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "exemple",
  GIT_AUTHOR_EMAIL: "exemple@coffre.example",
  GIT_COMMITTER_NAME: "exemple",
  GIT_COMMITTER_EMAIL: "exemple@coffre.example",
};

function git(...args: string[]): string {
  const { status, stdout, stderr } = capture("git", ["-C", folder, ...args], ENV);
  if (status !== 0) throw new Error(`git ${args.join(" ")} : ${stderr}`);
  return stdout;
}

function write(path: string, text: string) {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), text);
}

/** Écrit ces fichiers et les commite ; rend le commit. */
function commit(message: string, files: Record<string, string>): string {
  for (const [path, text] of Object.entries(files)) write(path, text);
  git("add", "--all");
  git("commit", "--quiet", "--message", message);
  return git("rev-parse", "HEAD");
}

/** Une branche neuve, partie de main : chaque essai a la sienne. */
function branch(name: string, from = "main") {
  git("switch", "--quiet", "--create", name, from);
}

/** La copie que lancent les hooks : elle ne dépend pas de la branche extraite, qui peut ne pas l'avoir. */
function review(args: string[], { input = "", approved = "" } = {}) {
  const script = join(folder, ".git/hooks/review-commits.mjs");
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { cwd: folder, encoding: "utf8", input, env: { ...ENV, OWNER_APPROVED: approved } });
  return { status, said: stdout + stderr };
}

const MANIFEST = { name: "coffre", dependencies: { react: "19.3.1" }, devDependencies: { "@types/node": "^22.0.0" } };
const EXAMPLES = { texts: [{ name: "vide" }, { name: "accents" }], files: [{ name: "un bloc" }] };
const TEST = 'it("ouvre", () => {});\nit("refuse", () => {});\n';

beforeAll(() => {
  git("init", "--quiet", "--initial-branch", "main");
  commit("Commence le dépôt", { "LISEZMOI.md": "avant les règles\n" });
  git("tag", "avant");
  for (const place of ["scripts", ".git/hooks"]) {
    for (const file of ["review-commits.mjs", "language.mjs"]) cpSync(join(root, "scripts", file), join(folder, place, file));
  }
  commit(`Pose la relecture des commits\n\n${WHY}`, { "package.json": JSON.stringify(MANIFEST), "test/node/lien.test.ts": TEST, "src/crypto/link.ts": "export {};\n", "docs/format/vectors.json": JSON.stringify(EXAMPLES), "docs/format/text.bin": "octets" });
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("message", () => {
  function said(message: string) {
    write(".git/MESSAGE", message);
    return review(["--message", ".git/MESSAGE"]);
  }

  it("dit ce que fait le commit, puis pourquoi", () => {
    expect(said(`Refuse un lien abîmé\n\n${WHY}`)).toEqual({ status: 0, said: "" });
    expect(said("Refuse un lien abîmé").said).toContain("le corps du message dit pourquoi");
    for (const title of ["wip", "Corrige", "tmp un deux trois"]) expect(said(`${title}\n\n${WHY}`).said, title).toContain("ce que fait le commit");
    // Ce que git écrit pour l'éditeur n'est pas une raison.
    expect(said("Refuse un lien abîmé\n\n# Please enter the commit message").status).toBe(1);
  });

  it("n'a qu'une signature, celle de son auteur", () => {
    for (const line of ["Co-Authored-By: Quelqu'un <a@b.example>", "Assisted-by: un outil", "Generated with [un outil](https://outil.example)", "\u{1F916}"]) {
      expect(said(`Refuse un lien abîmé\n\n${WHY}\n\n${line}`).said, line).toContain("signé par son auteur seul");
    }
  });
});

describe("index", () => {
  function staged(path: string, text: string, options = {}) {
    write(path, text);
    git("add", "--all", "--force");
    const found = review(["--staged"], options);
    git("reset", "--quiet", "--hard");
    return found;
  }

  it("ne laisse entrer ni jeton, ni fichier de secrets, sans jamais les répéter", () => {
    branch("secrets");
    const token = `ghp_${"a1B2".repeat(9)}`;
    const found = staged("src/essai.ts", `export const a = 1;\nconst jeton = "${token}";\n`);
    expect(found).toMatchObject({ status: 1 });
    expect(found.said).toContain("src/essai.ts:2 : jeton ou clé");
    expect(found.said).not.toContain(token);
    // Un jeton Cloudflare se reconnaît aussi sans le nom de sa variable.
    expect(staged("docs/essai.md", `cfut_${"a1B2".repeat(10)}\n`).said).toContain("docs/essai.md:1 : jeton ou clé");
    // Un export HAR contient les liens de la visite ; un rapport d'audit, des failles pas encore corrigées.
    for (const path of [".dev.vars", ".env.production", "cle.pem", "visite.har", "audit/FINAL-REPORT.md", "findings.json"]) {
      expect(staged(path, "x\n").said, path).toContain(`${path} : fichier de secrets ou rapport d'audit`);
    }
    expect(staged(".dev.vars.example", "DEV_SKIP_ACCESS=1\n").status).toBe(0);
  });

  it("ne laisse sortir aucun mot de la liste privée, ni dans un fichier, ni dans une signature", () => {
    branch("mots-prives");
    write(".git/mots", "# jamais publics\ncamille\\s+durand\n");
    git("config", "hooks.privateWords", join(folder, ".git/mots"));
    try {
      const found = staged("src/essai.ts", "// Relu par Camille  Durand\n");
      expect(found.said).toContain("src/essai.ts:1 : mot privé (ligne 2 de votre liste)");
      expect(found.said).not.toMatch(/durand/i);
      git("-c", "user.name=x", "commit", "--quiet", "--allow-empty", "--author", "Camille Durand <c@d.example>", "--message", `Refuse un lien abîmé\n\n${WHY}`);
      expect(review(["main..HEAD"]).said).toContain("mot privé");
    } finally {
      git("config", "--unset", "hooks.privateWords");
    }
  });

  it("ne va pas sur main sans l'accord du propriétaire", () => {
    git("switch", "--quiet", "main");
    expect(staged("src/essai.ts", "export {};\n").said).toContain("on ne commite pas sur main");
    expect(staged("src/essai.ts", "export {};\n", { approved: "oui, vas-y" }).status).toBe(0);
  });
});

describe("commits", () => {
  it("laisse passer un commit ordinaire", () => {
    branch("ordinaire");
    commit(`Refuse un lien abîmé\n\n${WHY}`, { "src/client/lien.ts": "export {};\n" });
    expect(review(["main..HEAD"])).toEqual({ status: 0, said: "1 commit(s) relu(s), rien à reprendre.\n" });
  });

  it("montre à la relecture les garde-fous et le cœur touchés", () => {
    branch("sensible");
    commit(`Change une règle et le chiffrement\n\n${WHY}`, { "AGENTS.md": "x\n", "src/crypto/link.ts": "export const a = 1;\n" });
    const { status, said } = review(["main..HEAD"]);
    expect(status).toBe(0);
    expect(said).toMatch(/À relire avant la fusion[\s\S]*garde-fous : AGENTS\.md[\s\S]*cœur sensible : src\/crypto\/link\.ts/);
  });

  it("refuse des tests retirés en silence", () => {
    branch("tests");
    commit(`Range le dossier des liens\n\n${WHY}`, { "test/node/lien.test.ts": 'it("ouvre", () => {});\n' });
    expect(review(["main..HEAD"]).said).toContain("1 test(s) de moins, dans test/node/lien.test.ts (−1)");
    git("commit", "--quiet", "--amend", "--message", `Range le dossier des liens\n\nLe test du refus répétait celui de l'architecture.`);
    expect(review(["main..HEAD"])).toMatchObject({ status: 0, said: expect.stringContaining("tests retirés : test/node/lien.test.ts (−1)") });
  });

  it("refuse une dépendance qui n'est ni exacte, ni nommée", () => {
    branch("dependance");
    const added = { ...MANIFEST, dependencies: { ...MANIFEST.dependencies, "left-pad": "^1.3.0" } };
    commit(`Aligne les colonnes du tableau\n\n${WHY}`, { "package.json": JSON.stringify(added) });
    const { said } = review(["main..HEAD"]);
    expect(said).toContain("left-pad@^1.3.0 s'installe en version exacte");
    expect(said).toContain("nouvelle dépendance left-pad : nommez-la");
    added.dependencies["left-pad"] = "1.3.0";
    commit(`Épingle la version de left-pad\n\n${WHY}`, { "package.json": JSON.stringify(added) });
    // Seule la dernière version est relue ici : elle est exacte, et la relecture la verra.
    expect(review(["HEAD~1..HEAD"])).toMatchObject({ status: 0, said: expect.stringContaining("dépendance left-pad : ^1.3.0 → 1.3.0") });
  });

  it("refuse aussi une version qui n'est plus exacte, sauf là où elle ne l'a jamais été", () => {
    branch("versions");
    commit(`Suit les versions de React\n\n${WHY}`, { "package.json": JSON.stringify({ ...MANIFEST, dependencies: { react: "^19.3.1" } }) });
    expect(review(["main..HEAD"]).said).toContain("react@^19.3.1 s'installe en version exacte");
    commit(`Avance les types de Node\n\n${WHY}`, { "package.json": JSON.stringify({ ...MANIFEST, devDependencies: { "@types/node": "^22.1.0" } }) });
    expect(review(["HEAD~1..HEAD"]).status).toBe(0);
  });

  it("laisse ajouter un exemple publié du format, jamais en changer ni en retirer un", () => {
    branch("exemples");
    commit(`Ajoute un exemple de texte\n\n${WHY}`, { "docs/format/vectors.json": JSON.stringify({ ...EXAMPLES, texts: [...EXAMPLES.texts, { name: "long" }] }) });
    expect(review(["main..HEAD"]).status).toBe(0);
    commit(`Refait les exemples du format\n\n${WHY}`, { "docs/format/vectors.json": JSON.stringify({ ...EXAMPLES, texts: [{ name: "vide" }, { name: "autre" }] }), "docs/format/text.bin": "refaits" });
    const { said } = review(["HEAD~1..HEAD"]);
    expect(said).toContain('exemples publiés changés ou retirés : texts : {"name":"accents"}');
    expect(said).toContain("docs/format/text.bin");
  });

  it("montre chaque exception au linter ajoutée", () => {
    branch("exception");
    commit(`Garde un caractère de contrôle\n\n${WHY}`, { "src/client/a.ts": "// oxlint-disable-next-line no-control-regex -- on retire justement ceux-là\nexport const a = 1;\n" });
    expect(review(["main..HEAD"]).said).toContain("exception au linter : // oxlint-disable-next-line no-control-regex");
  });

  it("relit ce qu'on écrit à la main dans une fusion", () => {
    branch("cote");
    commit(`Ajoute un fichier à côté\n\n${WHY}`, { "src/cote.ts": "export {};\n" });
    branch("fusion");
    commit(`Ajoute un autre fichier\n\n${WHY}`, { "src/autre.ts": "export {};\n" });
    git("merge", "--quiet", "--no-ff", "--no-commit", "cote");
    commit("Merge branch 'cote' into fusion", { "src/cote.ts": `export const cle = "ghp_${"a1B2".repeat(9)}";\n` });
    const { status, said } = review(["main..HEAD"]);
    expect(status).toBe(1);
    expect(said).toContain("fusion retouchée à la main");
    expect(said).toContain("src/cote.ts:1 : jeton ou clé");
  });

  it("n'épargne un vieux commit que tant que la base n'a pas ces règles", () => {
    branch("vieux", "avant");
    commit("wip", { "src/vieux.ts": "export {};\n" });
    // Parti d'avant les règles pour y échapper : la base les a, il est relu.
    expect(review(["main..HEAD"]).said).toContain("« wip » : le titre dit en une phrase");
    // Le jour où elles arrivent, le travail déjà fait n'est pas refusé.
    expect(review(["avant..HEAD"])).toEqual({ status: 0, said: "" });
  });
});

describe("push", () => {
  /** Ce que git donne au hook : la référence d'ici, son commit, celle de GitHub, et ce qu'elle vaut. */
  const line = (sha: string, ref: string, before = NOBODY) => `refs/heads/x ${sha} ${ref} ${before}\n`;

  beforeAll(() => {
    git("update-ref", "refs/remotes/origin/main", "main");
    branch("pousse");
    commit(`Refuse un lien abîmé\n\n${WHY}`, { "src/client/lien.ts": "export {};\n" });
  });

  it("laisse partir une branche, puis la fait contrôler", () => {
    expect(review(["--push"], { input: line(git("rev-parse", "HEAD"), "refs/heads/pousse") })).toMatchObject({ status: 0 });
  });

  it("n'avance main et n'efface rien sans les mots du propriétaire", () => {
    const head = git("rev-parse", "HEAD");
    const refused = [line(head, "refs/heads/main", git("rev-parse", "main")), line(NOBODY, "refs/heads/pousse", head)];
    for (const input of refused) expect(review(["--push"], { input }), input).toMatchObject({ status: 1, said: expect.stringContaining("attend le « oui » du propriétaire") });
    expect(review(["--push"], { input: refused[0] ?? "", approved: "oui, pousse" })).toMatchObject({ status: 0 });
    // Un effacement permis : il n'y a rien à contrôler.
    expect(review(["--push"], { input: refused[1] ?? "", approved: "oui, efface-la" })).toMatchObject({ status: 3 });
  });

  it("ne laisse partir une étiquette deploy-… que signée, quoi qu'on dise", () => {
    git("tag", "deploy-20261224-1200");
    expect(review(["--push"], { input: line(git("rev-parse", "HEAD"), "refs/tags/deploy-20261224-1200"), approved: "oui" }).said).toContain("pnpm deploy:prod");
  });

  it("ne laisse partir que ce qui est contrôlé", () => {
    const head = git("rev-parse", "HEAD");
    expect(review(["--push"], { input: line(git("rev-parse", "HEAD~1"), "refs/heads/pousse") }).said).toContain("pas ce qui sera contrôlé");
    write("src/oubli.ts", "export {};\n");
    expect(review(["--push"], { input: line(head, "refs/heads/pousse") }).said).toContain("pas ce qui sera contrôlé");
    rmSync(join(folder, "src/oubli.ts"));
  });
});
