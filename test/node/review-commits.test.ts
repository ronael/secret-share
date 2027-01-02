/**
 * La première relecture des commits, essayée sur un vrai dépôt jetable : chaque règle est prouvée par
 * la faute qu'elle refuse. Les hooks git et la CI lancent ce même script (`pnpm hooks`, ci.yml).
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
function review(args: string[], { input = "", approved = "", node = process.versions.node } = {}) {
  const script = join(folder, ".git/hooks/review-commits.mjs");
  const version = `Object.defineProperty(process, "versions", { value: { ...process.versions, node: "${node}" } });`;
  const { status, stdout, stderr } = spawnSync(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(version)}`, script, ...args], {
    cwd: folder,
    encoding: "utf8",
    input,
    env: { ...ENV, OWNER_APPROVED: approved },
  });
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
      // Git écrit lui-même le titre d'une fusion ou d'un retour en arrière, mais pas cela.
      for (const title of ["Refuse un lien abîmé", "Merge branch 'essai'", 'Revert "Refuse un lien abîmé"']) expect(said(`${title}\n\n${WHY}\n\n${line}`).said, line).toContain("signé par son auteur seul");
    }
    expect(said("Merge branch 'essai'")).toEqual({ status: 0, said: "" });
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

  it("lit tous les noms et tous les contenus, même ceux que git abrège ou met entre guillemets", () => {
    branch("noms");
    for (const path of ["clé.pem", "données/.env", "visite du site [1].har", "à garder/certificat.p12"]) {
      expect(staged(path, "\0\u0001x\n").said, path).toContain(`${path} : fichier de secrets ou rapport d'audit`);
    }
    const token = `npm_${"a1B2".repeat(9)}`;
    // Un contenu binaire, que git résume d'un mot ; une ligne qui ressemble à un en-tête du diff.
    expect(staged("image à lire.bin", `\0${token}\n`).said).toContain("image à lire.bin:1 : jeton ou clé");
    expect(staged("src/essai.ts", `++ b/ailleurs\n${token}\n`).said).toContain("src/essai.ts:2 : jeton ou clé");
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
    commit(`Dit comment lancer le site\n\n${WHY}`, { "LISEZMOI.md": "pnpm dev\n" });
    expect(review(["main..HEAD"])).toEqual({ status: 0, said: "1 commit(s) relu(s), rien à reprendre.\n" });
  });

  it("montre à la relecture les garde-fous et le cœur touchés", () => {
    branch("sensible");
    commit(`Change une règle et le chiffrement\n\n${WHY}`, { "AGENTS.md": "x\n", "src/crypto/link.ts": "export const a = 1;\n" });
    const { status, said } = review(["main..HEAD"]);
    expect(status).toBe(0);
    expect(said).toMatch(/À relire avant la fusion[\s\S]*garde-fous : AGENTS\.md[\s\S]*cœur sensible : src\/crypto\/link\.ts/);
  });

  it("montre aussi ce qui reçoit le jeton Cloudflare, ce qui part chez les visiteurs, et les commandes", () => {
    branch("etendue");
    const files = ["scripts/github.mjs", "public/robots.txt", "src/dashboard/protocol.ts", "src/client/main.tsx", ".claude/commands/été.md"];
    commit(`Change des fichiers de partout\n\n${WHY}`, { ...Object.fromEntries(files.map((file) => [file, "x\n"])), "package.json": JSON.stringify({ ...MANIFEST, scripts: { check: "true" } }) });
    const { status, said } = review(["main..HEAD"]);
    expect(status).toBe(0);
    for (const file of files) expect(said).toContain(file);
    expect(said).toContain("commandes de package.json : check");
  });

  it("montre aussi ce qui part chez qui installe le service, et ce qui tient sa publication", () => {
    branch("installee");
    const core = [".dockerignore", "Dockerfile", "compose.yaml", "src/server/main.ts"];
    const guards = ["test/node/image-run.test.ts", "test/node/image.test.ts"];
    commit(`Change l'image Docker\n\n${WHY}`, Object.fromEntries([...core, ...guards].map((file) => [file, "x\n"])));
    const { status, said } = review(["main..HEAD"]);
    expect(status).toBe(0);
    expect(said).toContain(`garde-fous : ${guards.join(", ")}`);
    expect(said).toContain(`cœur sensible : ${core.join(", ")}`);
  });

  it("ne laisse aucun titre effacer ou cacher ce qu'elle montre", () => {
    branch("invisible");
    commit(`Range\u001B[2K\u001B[1A \u202Eles liens\rautrement\n\n${WHY}`, { "AGENTS.md": "x\n" });
    const { said } = review(["main..HEAD"]);
    expect(said).toContain("garde-fous : AGENTS.md");
    expect(said).not.toMatch(/[^\P{C}\n]/u);
  });

  it("refuse des tests retirés en silence", () => {
    branch("tests");
    commit(`Range le dossier des liens\n\n${WHY}`, { "test/node/lien.test.ts": 'it("ouvre", () => {});\n' });
    expect(review(["main..HEAD"]).said).toContain("test(s) disparu(s) : « refuse »");
    git("commit", "--quiet", "--amend", "--message", `Range le dossier des liens\n\nLe test du refus répétait celui de l'architecture.`);
    expect(review(["main..HEAD"])).toMatchObject({ status: 0, said: expect.stringContaining("test(s) disparu(s) : « refuse »") });
  });

  it("voit un test remplacé par un autre, mis en commentaire ou vidé, mais pas un test déplacé", () => {
    branch("tests-remplaces");
    const path = "test/node/lien.test.ts";
    commit(`Range le dossier des liens\n\n${WHY}`, { [path]: 'it("ouvre", () => {});\nit.each([1, 2])("compte %i", () => {});\n' });
    expect(review(["main..HEAD"])).toMatchObject({ status: 1, said: expect.stringContaining("test(s) disparu(s) : « refuse »") });
    commit(`Range encore les liens\n\n${WHY}`, { [path]: '/*\nit("ouvre", () => {});\n*/\n// it.each([1, 2])("compte %i", () => {});\n' });
    expect(review(["HEAD~1..HEAD"]).said).toContain("test(s) disparu(s) : « ouvre », « compte %i »");
    commit(`Vérifie deux choses\n\n${WHY}`, { [path]: 'it("ouvre", () => {\n  expect(1).toBe(1);\n  expect(2).toBe(2);\n});\n' });
    commit(`Vérifie une chose\n\n${WHY}`, { [path]: 'it("ouvre", () => {\n  expect(1).toBe(1);\n});\n' });
    expect(review(["HEAD~1..HEAD"])).toMatchObject({ status: 0, said: expect.stringContaining("vérifications en moins : test/node/lien.test.ts (−1)") });
    rmSync(join(folder, path));
    commit(`Range le fichier ailleurs\n\n${WHY}`, { "test/node/liens/ouvrir.test.ts": 'it("ouvre", () => {\n  expect(1).toBe(1);\n});\n' });
    expect(review(["HEAD~1..HEAD"])).toEqual({ status: 0, said: "1 commit(s) relu(s), rien à reprendre.\n" });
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

  it("montre chaque paquet que le verrou ajoute ou retire, et refuse une empreinte qui change seule", () => {
    branch("verrou");
    const lock = (packages: Record<string, string>) => {
      const entries = Object.entries(packages).map(([name, hash]) => `  '${name}':\n    resolution: {integrity: sha512-${hash}}\n`);
      return `lockfileVersion: '9.0'\n\npackages:\n\n${entries.join("\n")}\nsnapshots:\n\n  '@x/a@1.0.0': {}\n`;
    };
    commit(`Pose le verrou des paquets\n\n${WHY}`, { "pnpm-lock.yaml": lock({ "@x/a@1.0.0": "un", "b@2.0.0": "deux" }) });
    // Avec package.json dans le même commit : c'est là que rien ne se voyait.
    commit(`Avance un paquet du dépôt\n\n${WHY}`, { "package.json": JSON.stringify({ ...MANIFEST, name: "autre" }), "pnpm-lock.yaml": lock({ "@x/a@1.0.0": "un", "b@2.0.1": "trois", "c@1.0.0": "quatre" }) });
    expect(review(["HEAD~1..HEAD"])).toMatchObject({ status: 0, said: expect.stringContaining("pnpm-lock.yaml : + b@2.0.1, + c@1.0.0, − b@2.0.0") });
    commit(`Répare le verrou des paquets\n\n${WHY}`, { "pnpm-lock.yaml": lock({ "@x/a@1.0.0": "autre", "b@2.0.1": "trois", "c@1.0.0": "quatre" }) });
    expect(review(["HEAD~1..HEAD"])).toMatchObject({ status: 1, said: expect.stringContaining("@x/a@1.0.0 : même version, autre empreinte") });
    commit(`Force la version d'un paquet\n\n${WHY}`, { "package.json": JSON.stringify({ ...MANIFEST, name: "autre", resolutions: { "@x/a": "1.0.1" } }) });
    expect(review(["HEAD~1..HEAD"]).said).toContain("nouvelle dépendance @x/a : nommez-la");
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

  it("montre chaque contrôle éteint, du linter ou des types", () => {
    branch("exception");
    const silenced = ["oxlint-disable-next-line no-control-regex -- on retire justement ceux-là", "@ts-expect-error"].map((directive) => `// ${directive}\n`);
    commit(`Garde un caractère de contrôle\n\n${WHY}`, { "src/client/a.ts": `${silenced.join("")}export const a = 1;\n` });
    expect(review(["main..HEAD"]).said).toMatch(/contrôle éteint : .*no-control-regex -- on retire[\s\S]*contrôle éteint : .*@ts-expect-error/);
  });

  it("montre ce qu'un diff ne laisse pas lire, et refuse un lien symbolique", () => {
    branch("illisible");
    commit(`Ajoute une image au dépôt\n\n${WHY}`, { "docs/image à lire.png": "\0\u0001x" });
    expect(review(["main..HEAD"])).toMatchObject({ status: 0, said: expect.stringContaining("contenu binaire, à ouvrir pour le relire : docs/image à lire.png") });
    symlinkSync("/etc", join(folder, "docs/ailleurs"));
    commit(`Ajoute un raccourci au dépôt\n\n${WHY}`, {});
    expect(review(["HEAD~1..HEAD"])).toMatchObject({ status: 1, said: expect.stringContaining("lien symbolique ou sous-module : docs/ailleurs") });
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

  it("applique ses règles à un commit sans passé, et à ce qu'une fusion change", () => {
    git("switch", "--quiet", "--orphan", "ailleurs");
    commit(`Commence ailleurs\n\n${WHY}`, { ".claude/settings.json": "{}\n" });
    branch("greffe");
    git("merge", "--quiet", "--allow-unrelated-histories", "--message", "Merge branch 'ailleurs' into greffe", "ailleurs");
    expect(review(["main..HEAD"]).said).toContain("garde-fous : .claude/settings.json");
    branch("cote-propre");
    commit(`Ajoute un fichier de plus\n\n${WHY}`, { "src/client/cote.ts": "export {};\n" });
    branch("fusion-chargee");
    commit(`Ajoute un fichier ici\n\n${WHY}`, { "src/client/ici.ts": "export {};\n" });
    git("merge", "--quiet", "--no-ff", "--no-commit", "cote-propre");
    commit("Merge branch 'cote-propre' into fusion-chargee", { "docs/format/text.bin": "refaits", "package.json": JSON.stringify({ ...MANIFEST, dependencies: { ...MANIFEST.dependencies, "left-pad": "1.3.0" } }) });
    const { status, said } = review(["HEAD~1..HEAD"]);
    expect(status).toBe(1);
    expect(said).toContain("exemples publiés changés ou retirés : docs/format/text.bin");
    expect(said).toContain("nouvelle dépendance left-pad : nommez-la");
  });

  it("ne demande rien à une fusion que git a faite seul, même après un conflit réglé en gardant les deux côtés", () => {
    branch("gauche");
    commit(`Ajoute une dépendance : zod\n\n${WHY}`, { "package.json": JSON.stringify({ ...MANIFEST, dependencies: { ...MANIFEST.dependencies, zod: "4.0.0" } }) });
    branch("droite");
    commit(`Ajoute une dépendance : hono\n\n${WHY}`, { "package.json": JSON.stringify({ ...MANIFEST, dependencies: { ...MANIFEST.dependencies, hono: "4.0.0" } }) });
    expect(capture("git", ["-C", folder, "merge", "--no-ff", "--no-commit", "gauche"], ENV).status).toBe(1);
    commit("Merge branch 'gauche' into droite", { "package.json": JSON.stringify({ ...MANIFEST, dependencies: { ...MANIFEST.dependencies, hono: "4.0.0", zod: "4.0.0" } }) });
    expect(review(["HEAD~1..HEAD"])).toMatchObject({ status: 0 });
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

describe("un Node qui ne sait pas dire à un script qu'on le lance", () => {
  it.each(["20.19.0", "22.18.0", "23.11.1", "24.1.0"])("ne passe pas pour une relecture sans défaut : %s", (node) => {
    expect(review(["--staged"], { node })).toMatchObject({ status: 1, said: expect.stringContaining(`Node ${node} ne convient pas`) });
  });

  it.each(["22.19.0", "24.2.0", "25.0.0"])("laisse relire tous les autres : %s", (node) => {
    expect(review(["--staged"], { node })).toEqual({ status: 0, said: "" });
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

  it("ne laisse pas main reculer, quoi qu'on dise : une vieille version passerait pour la dernière", () => {
    const [head, older] = [git("rev-parse", "HEAD"), git("rev-parse", "main")];
    expect(review(["--push"], { input: line(older, "refs/heads/main", head), approved: "oui, pousse" })).toMatchObject({ status: 1, said: expect.stringContaining("main reculerait") });
    // Ailleurs, chacun récrit sa propre branche.
    expect(review(["--push"], { input: line(older, "refs/heads/pousse", head) }).said).not.toContain("reculerait");
  });

  it("ne laisse partir aucune étiquette deploy-…, quoi qu'on dise : GitHub les pose ; et n'en efface qu'avec l'accord", () => {
    const [tag, head] = ["refs/tags/deploy-20261224-1200", git("rev-parse", "HEAD")];
    for (const before of [NOBODY, git("rev-parse", "main")]) {
      expect(review(["--push"], { input: line(head, tag, before), approved: "oui" })).toMatchObject({ status: 1, said: expect.stringContaining("GitHub la pose") });
    }
    // Une copie retire celles de l'original, et chacun les siennes quand GitHub en a oublié l'approbation (docs/deploy.fr.md).
    expect(review(["--push"], { input: line(NOBODY, tag, head) })).toMatchObject({ status: 1, said: expect.stringContaining("attend le « oui » du propriétaire") });
    expect(review(["--push"], { input: line(NOBODY, tag, head), approved: "oui, retire-la" })).toMatchObject({ status: 3 });
  });

  it("relit les commits que publie une étiquette, et son message", () => {
    const head = git("rev-parse", "HEAD");
    git("commit", "--quiet", "--allow-empty", "--message", "wip");
    expect(review(["--push"], { input: line(git("rev-parse", "HEAD"), "refs/tags/essai") })).toMatchObject({ status: 1, said: expect.stringContaining("« wip »") });
    git("reset", "--quiet", "--hard", head);
    // Rien de neuf ne part : l'étiquette d'un commit déjà publié.
    expect(review(["--push"], { input: line(git("rev-parse", "main"), "refs/tags/essai") })).toMatchObject({ status: 3 });
    git("tag", "--annotate", "essai", "main", "--message", `Un jeton : ghp_${"a1B2".repeat(9)}`);
    expect(review(["--push"], { input: line(git("rev-parse", "essai"), "refs/tags/essai") })).toMatchObject({ status: 1, said: expect.stringContaining("refs/tags/essai : jeton ou clé") });
  });

  it("ne laisse partir que ce qui est contrôlé", () => {
    const before = git("rev-parse", "HEAD");
    const head = commit(`Dit comment lancer le site\n\n${WHY}`, { "LISEZMOI.md": "pnpm dev\n" });
    expect(review(["--push"], { input: line(before, "refs/heads/pousse") }).said).toContain("pas ce qui sera contrôlé");
    write("src/oubli.ts", "export {};\n");
    expect(review(["--push"], { input: line(head, "refs/heads/pousse") }).said).toContain("pas ce qui sera contrôlé");
    rmSync(join(folder, "src/oubli.ts"));
  });
});
