// Le commit d'où part la construction : la page le donne, pour qu'on retrouve son code.
import { spawnSync } from "node:child_process";

/**
 * L'empreinte complète du commit extrait dans `directory`. Jamais abrégée ici : la longueur
 * d'une empreinte courte dépend du clone, et la construction doit rendre partout les mêmes
 * octets. Null sans dépôt git (une archive téléchargée), ou dans le sous-dossier d'un autre
 * dépôt, dont le commit ne dirait rien de ce code-ci.
 */
export function commitOf(directory) {
  const { status, stdout } = spawnSync("git", ["rev-parse", "--show-prefix", "HEAD"], { cwd: directory, encoding: "utf8" });
  if (status !== 0) return null;
  const [prefix, commit = ""] = stdout.split("\n");
  return prefix === "" && /^[0-9a-f]{40,64}$/.test(commit) ? commit : null;
}
