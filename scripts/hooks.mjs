// Installe les hooks git du dépôt, une fois par clone : tous ses dossiers de travail les partagent.
//
// Ils sont copiés dans .git/hooks, et non branchés sur .githooks par `core.hooksPath`. Git lancerait
// sinon ceux de la branche extraite, donc ceux d'une pull request dès qu'on la récupère pour la lire.
// Ici, rien ne change tant qu'on ne relance pas cette commande, depuis un arbre relu. C'est aussi pour
// cela que `pnpm install` ne l'appelle pas.
//
// Usage : pnpm hooks            les installe, ou les met à jour
//         pnpm hooks --remind   dit s'ils manquent ou ont vieilli, sans rien écrire (à la fin de pnpm check)
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { capture, root } from "./cloudflare.mjs";
import { say } from "./language.mjs";

/** Les hooks, et les deux scripts qu'ils lancent : aucun autre fichier de l'arbre n'y sert. */
const SOURCES = [...readdirSync(join(root, ".githooks")).map((name) => join(".githooks", name)), "scripts/review-commits.mjs", "scripts/language.mjs"];
/** Écrite en tête de chaque fichier installé : elle distingue les nôtres de ceux que quelqu'un aurait déjà. */
const MARK = "Read by git from .git/hooks: installed by `pnpm hooks`.";

/** Ce qui s'installe : le fichier, avec notre marque sous sa première ligne si elle désigne un interpréteur. */
function installed(source) {
  const text = readFileSync(join(root, source), "utf8");
  const comment = source.endsWith(".mjs") ? "//" : "#";
  const [first = "", ...rest] = text.split("\n");
  return first.startsWith("#!") ? [first, `${comment} ${MARK}`, ...rest].join("\n") : `${comment} ${MARK}\n${text}`;
}

const git = capture("git", ["-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"]);
const target = resolve(root, git.stdout, "hooks");
const files = SOURCES.map((source) => ({ path: join(target, basename(source)), text: installed(source) }));
const current = ({ path }) => (existsSync(path) ? readFileSync(path, "utf8") : null);

if (process.argv.includes("--remind")) {
  // En CI, ou dans une archive sans dépôt git, personne ne commite.
  if (git.status === 0 && !process.env.CI && files.some((file) => current(file) !== file.text)) {
    console.log(say("Les hooks git de ce clone manquent ou ont vieilli : lancez « pnpm hooks ».", 'This clone\'s git hooks are missing or out of date: run "pnpm hooks".'));
  }
} else {
  const foreign = files.filter((file) => current(file) !== null && !current(file).includes(MARK));
  if (git.status !== 0 || foreign.length > 0) {
    console.error(
      git.status === 0
        ? say(`Déjà là, et pas à nous : ${foreign.map(({ path }) => path).join(", ")}. Déplacez-les d'abord.`, `Already there, and not ours: ${foreign.map(({ path }) => path).join(", ")}. Move them first.`)
        : say("Pas de dépôt git ici.", "No git repository here."),
    );
    process.exit(1);
  }
  mkdirSync(target, { recursive: true });
  for (const { path, text } of files) {
    writeFileSync(path, text);
    if (extname(path) === "") chmodSync(path, 0o755);
  }
  console.log(say(`Hooks installés dans ${target}.`, `Hooks installed in ${target}.`));
}
