import type { CreateProblem } from "./store";

/** Où afficher le problème : sous le contenu, sous la phrase de passe, ou près du bouton. */
export function problemPlace(problem: CreateProblem): "content" | "passphrase" | "general" {
  if (problem === "empty" || problem === "text-too-long" || problem === "file-too-large") return "content";
  if (problem === "passphrase-empty") return "passphrase";
  return "general";
}
