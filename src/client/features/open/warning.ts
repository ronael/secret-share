import type { OpenMessages } from "./messages";
import type { Inside } from "./risky-archive";
import { isRiskyFile } from "./risky-file";

/**
 * De quoi se méfier avant d'ouvrir un fichier reçu : de lui, de ce que contient une archive, ou d'une
 * archive dont on ne peut pas voir le contenu. `inside` est null tant que le fichier n'est pas arrivé.
 */
export function warningFor(name: string, inside: Inside | null, t: OpenMessages["file"]): string | null {
  if (isRiskyFile(name)) return t.risky;
  if (inside?.found === "risky") return t.riskyInside(inside.extension);
  return inside?.found === "unreadable" ? t.unreadable : null;
}
