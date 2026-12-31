import type { CreateProblem } from "./store";

/** Ce qui se corrige dans le contenu lui-même. */
const ABOUT_CONTENT: ReadonlySet<CreateProblem> = new Set<CreateProblem>([
  "empty",
  "text-too-long",
  "file-too-large",
  "files-too-large",
  "too-many-files",
  "folder",
  "file-changed",
  "photo-not-cleaned",
  "photo-hides-part",
  "photo-not-stamped",
  "stamped-too-large",
]);

/** Ceux dont le message nomme un fichier. */
const NAMING: ReadonlySet<CreateProblem | null> = new Set<CreateProblem>(["file-changed", "photo-not-cleaned", "photo-hides-part", "photo-not-stamped"]);

export const namesFile = (problem: CreateProblem | null): boolean => NAMING.has(problem);

/** Où afficher le problème : sous le contenu, sous le champ en cause, ou près du bouton. */
export function problemPlace(problem: CreateProblem): "content" | "watermark" | "passphrase" | "general" {
  if (ABOUT_CONTENT.has(problem)) return "content";
  if (problem === "watermark-empty") return "watermark";
  if (problem === "passphrase-empty") return "passphrase";
  return "general";
}
