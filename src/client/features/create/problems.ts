import { normalizePassphrase } from "../../../crypto";
import { projectConfig } from "../../../project/config/index";
import type { CreateProblem } from "./store";

/**
 * Une phrase de passe saisie, mais assez courte pour qu'on conseille de l'allonger.
 * Le conseil n'empêche rien : la phrase s'ajoute au lien, qui protège déjà le secret.
 */
export function isShortPassphrase(passphrase: string): boolean {
  const length = [...normalizePassphrase(passphrase)].length;
  return length > 0 && length < projectConfig.crypto.passphraseAdvisedLength;
}

/** Où afficher le problème : sous le contenu, sous la phrase de passe, ou près du bouton. */
export function problemPlace(problem: CreateProblem): "content" | "passphrase" | "general" {
  if (problem === "empty" || problem === "text-too-long" || problem === "file-too-large") return "content";
  if (problem === "passphrase-empty") return "passphrase";
  return "general";
}
