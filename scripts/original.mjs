// Ce qu'une copie du projet garde de l'instance d'origine sans le vouloir.
//
// Ses réglages arrivent déjà remplis, avec ceux de l'auteur. Une valeur oubliée enverrait chez lui
// les fichiers, les visiteurs, les signalements ou les dons de la copie, et ne se verrait qu'une fois
// le site en ligne : la mise en ligne les cherche donc toutes d'abord (scripts/deploy.mjs).
import { deployConfig, isPublished } from "../src/project/config/index.ts";
import { capture, DASHBOARD_FILE, root, SITE_FILE } from "./cloudflare.mjs";

/**
 * Le dépôt, le nom, le logo, le domaine, le compte Cloudflare et la page de soutien de l'instance
 * d'origine, tels que git les cherche. Le nom et le logo disent à un visiteur qu'il est sur le site
 * officiel : aucun autre ne les porte. Les crochets ne changent rien à la recherche : ils évitent
 * qu'un remplacement dans tout le dépôt change aussi cette liste.
 */
const REPOSITORY = "[r]onael/secret-share";
export const MARKS = [
  REPOSITORY,
  '"[R]ead Once Secret"',
  'logo: "[e]ye"',
  "[r]eadoncesecret\\.com",
  "[9]c3767f30db3e7da9021e3975ff07b2e",
  "buymeacoffee\\.com/[r]onael",
  "buy_me_a_coffee: [r]onael",
];

/** Là où une copie écrit ses propres valeurs. La documentation, elle, peut parler de l'original. */
const PLACES = [
  "src/project/config",
  // La comparaison avec d'autres services décrit l'instance d'origine : une copie la retire, ou la réécrit.
  ...(isPublished("compare") ? ["src/project/comparison.ts"] : []),
  SITE_FILE,
  DASHBOARD_FILE,
  // D'où ceux qui l'installent chez eux reçoivent l'image.
  "compose.yaml",
  ".github",
  "CODE_OF_CONDUCT.md",
  "CODE_OF_CONDUCT.fr.md",
];

/** Les lignes où une copie garde une valeur de l'original, « fichier:ligne ». Dans le dépôt d'origine, aucune. */
export function originalValues(directory = root, githubRepo = deployConfig.githubRepo) {
  const git = (...args) => capture("git", ["-C", directory, ...args]).stdout;
  // D'où vient le clone, plutôt que le réglage : c'est peut-être lui que la copie a oublié.
  const [, repository = githubRepo] = /github\.com[/:](.+?)(?:\.git)?\/?$/.exec(git("remote", "get-url", "origin")) ?? [];
  if (new RegExp(`^${REPOSITORY}$`, "i").test(repository)) return [];
  const lines = git("grep", "--line-number", "-I", "--extended-regexp", MARKS.join("|"), "--", ...PLACES).split("\n");
  // Un commentaire a le droit de parler de l'original.
  return lines.flatMap((line) => /^([^:]+:\d+):(?!\s*(?:\/\/|\/?\*|#))/.exec(line)?.[1] ?? []);
}
