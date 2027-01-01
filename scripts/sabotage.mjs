// Essaie le filet : introduit une faute volontaire à la fois (test/sabotages/) dans une copie du dépôt, et
// vérifie que le contrôle prévu la refuse. Une faute qui passe est un trou : un test affaibli, retiré, ou qui
// ne regardait pas ce qu'on croyait.
//
// Rien n'est touché dans ce dossier : la copie est à part, et s'efface à la fin.
//
// Usage : pnpm sabotage                   tout, sauf ce qui demande Chrome
//         pnpm sabotage crypto worker     ces listes seulement
//         pnpm sabotage --e2e             ce qui demande Chrome (environ une minute par faute)
//         pnpm sabotage --only "extrait"  les fautes dont le titre contient cet extrait
//         pnpm sabotage --part 2/4        une part sur quatre, pour que la CI les joue sur plusieurs machines
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { capture, root } from "./cloudflare.mjs";
import { say } from "./language.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { e2e: { type: "boolean", default: false }, only: { type: "string", default: "" }, part: { type: "string", default: "1/1" } } });
const LISTS = join(root, "test", "sabotages");

/** Les fautes demandées, avec le nom de leur liste. */
async function chosen() {
  const lists = readdirSync(LISTS).filter((file) => file !== "sabotage.ts").map((file) => file.replace(/\.ts$/, ""));
  const unknown = positionals.filter((name) => !lists.includes(name));
  if (unknown.length > 0) throw new Error(say(`liste inconnue : ${unknown.join(", ")} (il y a ${lists.join(", ")})`, `unknown list: ${unknown.join(", ")} (there are ${lists.join(", ")})`));
  const wanted = lists.filter((name) => positionals.length === 0 || positionals.includes(name));
  const loaded = await Promise.all(wanted.map(async (list) => (await import(`../test/sabotages/${list}.ts`)).default.map((sabotage) => ({ list, ...sabotage }))));
  const [part, parts] = values.part.split("/").map(Number);
  if (!(part >= 1 && part <= parts)) throw new Error(say(`part illisible : ${values.part} (attendu : 2/4)`, `unreadable part: ${values.part} (expected: 2/4)`));
  return loaded.flat().filter(({ caughtBy, title }) => (caughtBy === "e2e") === values.e2e && title.includes(values.only)).filter((_, index) => index % parts === part - 1);
}

/** Les types que wrangler tire des deux configurations : git ne les suit pas, et une CI toute neuve ne les a pas. */
const GENERATED_TYPES = ["worker-configuration.d.ts", "dashboard-configuration.d.ts"];

// Lancé par « git rebase --exec », ce script recevrait l'adresse du vrai dépôt (GIT_DIR), et y commiterait sa copie.
for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];

/** Ce que git suit ou suivrait, tel qu'il est sur le disque : la copie essaie le travail en cours. */
function copyTree(target) {
  const files = capture("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]).stdout.split("\0").filter((file) => file !== "" && existsSync(join(root, file)));
  for (const file of files) cpSync(join(root, file), join(target, file), { recursive: true });
  // Allumé après une intrusion, ce réglage vide le navigateur à chaque réponse, et cacherait ce qu'une faute y laisse :
  // la CI serait rouge le jour où la réparation doit passer. Les fautes s'essaient donc toujours sans lui.
  const config = join(target, "src/project/config/index.ts");
  writeFileSync(config, readFileSync(config, "utf8").replace("clearSiteData: true", "clearSiteData: false"));
  symlinkSync(join(root, "node_modules"), join(target, "node_modules"), "dir");
  cpSync(join(target, ".dev.vars.example"), join(target, ".dev.vars"));
  if (GENERATED_TYPES.some((types) => !existsSync(join(root, types)))) capture("corepack", ["pnpm", "types"]);
  for (const types of GENERATED_TYPES) cpSync(join(root, types), join(target, types));
  // Un dépôt à elle : la construction porte son commit, et des tests lisent la liste de ses fichiers.
  const identity = ["-c", "user.name=sabotage", "-c", "user.email=sabotage@coffre.example", "-c", "commit.gpgsign=false"];
  for (const args of [["init", "--quiet"], ["add", "--all"], [...identity, "commit", "--quiet", "--message", "copie"]]) {
    const { status, stderr } = capture("git", ["-C", target, ...args]);
    if (status !== 0) throw new Error(stderr);
  }
}

const bin = (name) => join("node_modules", ".bin", name);
const BUILD = [process.execPath, "scripts/build.mjs"];
/** Le projet TypeScript qui lit un fichier. */
const TYPES = [
  [/^src\/(?:worker|dashboard\/worker)\//, "tsconfig.worker.json"],
  [/^src\/cli\//, "tsconfig.cli.json"],
  [/^(?:src|test)\/server\//, "tsconfig.server.json"],
  [/^test\/worker\//, "test/tsconfig.worker.json"],
  [/^(?:test|scripts)\//, "test/tsconfig.node.json"],
  [/./, "tsconfig.client.json"],
];

/** Ce qui n'entre pas dans les fichiers construits : inutile de tout reconstruire pour une faute du Worker. */
const NOT_BUILT = /^(?:src\/(?:dashboard\/)?worker|test|docs|\.\w+)\//;
/** Les fichiers construits de la copie sont-ils ceux de la source sans faute ? */
let builtSound = false;

/** Les commandes qui jouent un contrôle ; la dernière doit refuser la faute. */
function commands({ caughtBy, file }, text) {
  if (caughtBy === "lint") return [[bin("oxlint"), "--deny-warnings", "--report-unused-disable-directives"]];
  if (caughtBy === "types") return [[bin("tsc"), "-p", TYPES.find(([pattern]) => pattern.test(file))[1]]];
  if (caughtBy === "e2e") return [BUILD, [process.execPath, "scripts/e2e.mjs"]];
  const runner = /^test\/(worker|server)\//.exec(caughtBy)?.[1] ?? "node";
  const test = [bin("vitest"), "run", "--config", `vitest.${runner}.config.ts`, "--bail", "1", caughtBy];
  // Un test qui lit les fichiers construits doit lire ceux de la faute. Le service sans Cloudflare contient aussi
  // le Worker : pour ses tests, tout se reconstruit.
  if (runner !== "server" && (!/support\/built|dist\/|"\.\/support"/.test(text) || (builtSound && NOT_BUILT.test(file)))) return [test];
  builtSound = NOT_BUILT.test(file);
  return [BUILD, test];
}

const run = (cwd, [command, ...args]) => spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1", FIRST_PROBLEM_ONLY: "1" }, maxBuffer: 1 << 28 });

/** Une faute mal écrite, que rien n'exécute : elle ferait échouer n'importe quel test. */
const UNREADABLE = /\b(?:SyntaxError|Transform failed|PARSE_ERROR|Failed to parse)\b/;

/** Joue un contrôle : refuse-t-il ? `broken` : la faute ne se construit pas, ou ne se lit pas. */
function verdict(cwd, sabotage) {
  const text = sabotage.caughtBy.startsWith("test/") ? readFileSync(join(cwd, sabotage.caughtBy), "utf8") : "";
  const steps = commands(sabotage, text);
  for (const [index, step] of steps.entries()) {
    const { status, stdout, stderr } = run(cwd, step);
    if (status === 0) continue;
    const said = `${stdout}${stderr}`;
    const broken = index < steps.length - 1 || UNREADABLE.test(said);
    return { refused: !broken, broken, said };
  }
  return { refused: false, broken: false, said: "" };
}

/** Ce qui cloche avec une faute, ou null si le filet la refuse. */
function problemOf(cwd, sabotage, sound) {
  const path = join(cwd, sabotage.file);
  const source = readFileSync(path, "utf8");
  const found = source.split(sabotage.before).length - 1;
  if (found !== 1) return say(`l'extrait à remplacer est ${found} fois dans ${sabotage.file} : le code a changé, refaites la faute`, `the excerpt to replace is ${found} times in ${sabotage.file}: the code changed, write the fault again`);
  // Sans la faute, le contrôle doit passer : sinon, son échec ne dirait rien d'elle.
  if (!sound.has(sabotage.caughtBy)) sound.set(sabotage.caughtBy, verdict(cwd, sabotage));
  const before = sound.get(sabotage.caughtBy);
  if (before.refused || before.broken) return say(`${sabotage.caughtBy} échoue déjà sans la faute :\n${before.said.slice(-2000)}`, `${sabotage.caughtBy} already fails without the fault:\n${before.said.slice(-2000)}`);
  writeFileSync(path, source.replace(sabotage.before, () => sabotage.after));
  try {
    const { refused, broken, said } = verdict(cwd, sabotage);
    if (refused) return null;
    return broken
      ? say(`la faute ne se construit pas, elle ne prouve rien :\n${said.slice(-2000)}`, `the fault does not build, it proves nothing:\n${said.slice(-2000)}`)
      : say(`${sabotage.caughtBy} la laisse passer`, `${sabotage.caughtBy} lets it through`);
  } finally {
    writeFileSync(path, source);
  }
}

const sabotages = await chosen();
const copy = mkdtempSync(join(tmpdir(), "sabotage-"));
const holes = [];
try {
  copyTree(copy);
  const sound = new Map();
  for (const [index, sabotage] of sabotages.entries()) {
    const problem = problemOf(copy, sabotage, sound);
    if (problem !== null) holes.push(sabotage);
    const mark = problem === null ? say("refusée", "refused") : say("TROU   ", "HOLE   ");
    console.log(`${String(index + 1).padStart(3)}/${sabotages.length} ${mark} ${sabotage.breaks.padEnd(4)} ${sabotage.title}`);
    if (problem !== null) console.log(`      ${problem}`);
  }
} finally {
  rmSync(copy, { recursive: true, force: true });
}
if (holes.length > 0) {
  console.error(say(`\n${holes.length} faute(s) sur ${sabotages.length} passent : renforcez le contrôle nommé, ne retirez pas la faute.`, `\n${holes.length} fault(s) out of ${sabotages.length} get through: strengthen the named check, do not remove the fault.`));
  process.exit(1);
}
console.log(say(`\n${sabotages.length} fautes essayées, toutes refusées.`, `\n${sabotages.length} faults tried, all refused.`));
