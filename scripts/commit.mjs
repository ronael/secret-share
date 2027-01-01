// Le commit d'où part la construction : la page le donne, pour qu'on retrouve son code.
import { spawnSync } from "node:child_process";

/** Une empreinte entière. */
const WHOLE = /^[0-9a-f]{40,64}$/;

/**
 * L'empreinte complète du commit extrait dans `directory`. Jamais abrégée ici : la longueur
 * d'une empreinte courte dépend du clone, et la construction doit rendre partout les mêmes
 * octets. Sans dépôt git (une archive téléchargée, une image Docker), c'est `given`, que donne
 * qui construit, ou null. Null aussi dans le sous-dossier d'un autre dépôt, dont le commit ne
 * dirait rien de ce code-ci.
 */
export function commitOf(directory, given = process.env.SOURCE_COMMIT ?? "") {
  const { status, stdout } = spawnSync("git", ["rev-parse", "--show-prefix", "HEAD"], { cwd: directory, encoding: "utf8" });
  if (status !== 0) return WHOLE.test(given) ? given : null;
  const [prefix, commit = ""] = stdout.split("\n");
  return prefix === "" && WHOLE.test(commit) ? commit : null;
}
