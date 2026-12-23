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
]);

/** Où afficher le problème : sous le contenu, sous la phrase de passe, ou près du bouton. */
export function problemPlace(problem: CreateProblem): "content" | "passphrase" | "general" {
  if (ABOUT_CONTENT.has(problem)) return "content";
  if (problem === "passphrase-empty") return "passphrase";
  return "general";
}
