import { projectConfig } from "../../../project/config/index";
import { formatSize } from "../../core/format";
import type { CreateMode, CreateProblem } from "./store";

/** Ce qu'on dit à la personne quand la création bloque, avec ce qu'elle peut faire. */
export function problemMessage(problem: CreateProblem, mode: CreateMode): string {
  switch (problem) {
    case "empty":
      return mode === "text" ? "Écrivez d'abord le secret à transmettre." : "Choisissez d'abord un fichier.";
    case "text-too-long":
      return `Ce texte dépasse ${formatSize(projectConfig.limits.textMaxBytes)}. Pour un contenu plus long, envoyez-le comme fichier.`;
    case "file-too-large":
      return `Ce fichier dépasse ${formatSize(projectConfig.limits.fileMaxBytes)}, la taille maximale.`;
    case "passphrase-empty":
      return "Choisissez une phrase de passe, ou désactivez-la.";
    case "session-expired":
      return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
    case "rate-limited":
      return `Trop de secrets créés d'un coup depuis cette connexion\u00a0: au plus ${projectConfig.limits.creationsPerMinute} par minute. Réessayez dans une minute.`;
    case "daily-limit":
      return "Le service a reçu trop de secrets aujourd'hui. Réessayez demain.";
    case "network":
      return "L'envoi n'a pas abouti. Vérifiez votre connexion, puis réessayez.";
    case "server":
      return "Le serveur n'a pas pu enregistrer le secret. Réessayez dans un instant.";
  }
}

/** Où afficher le problème : sous le contenu, sous la phrase de passe, ou près du bouton. */
export function problemPlace(problem: CreateProblem): "content" | "passphrase" | "general" {
  if (problem === "empty" || problem === "text-too-long" || problem === "file-too-large") return "content";
  if (problem === "passphrase-empty") return "passphrase";
  return "general";
}
