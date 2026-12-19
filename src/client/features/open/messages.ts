import { projectConfig } from "../../../project/config/index";
import { formatDuration, formatSize } from "../../core/format";
import type { OpenPhase, SealedProblem } from "./store";
import type { SecretInfo } from "./usecases/open-secret";

/** Ce que le pli annonce avant d'être ouvert. */
export function sealedLabel(info: SecretInfo): string {
  if (info.kind === "text") return "Texte chiffré";
  // Sous 1 Mo, la taille n'aide pas à décider d'un téléchargement : on la tait.
  return info.approxBytes < 1_000_000 ? "Fichier chiffré" : `Fichier chiffré, environ ${formatSize(info.approxBytes)}`;
}

export function sealedProblemMessage(problem: SealedProblem, attemptsLeft: number | null): string {
  switch (problem) {
    case "passphrase-required":
      return "Saisissez la phrase de passe que l'expéditeur vous a donnée.";
    case "bad-passphrase":
      if (attemptsLeft === null) return "Cette phrase de passe ne convient pas.";
      return `Cette phrase de passe ne convient pas. Encore ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "essais" : "essai"}, puis le secret sera effacé.`;
    case "network":
      return "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.";
  }
}

export interface EndCopy {
  lead: string;
  soft: string;
  body: string;
}

/**
 * Ce qu'on dit quand il n'y a plus rien à ouvrir, et ce que la personne peut faire.
 * Chaque titre tient en deux lignes sur un ordinateur : l'écran ne saute pas.
 */
export function endCopy(phase: Extract<OpenPhase, { name: "gone" | "corrupt" | "invalid-link" }>): EndCopy {
  if (phase.name === "corrupt") {
    return {
      lead: "Ce secret est illisible.",
      soft: "Il a pu être modifié.",
      body: "Son contenu ne correspond plus au lien\u00a0: le déchiffrement a échoué. Demandez un nouveau lien à la personne qui vous l'a envoyé.",
    };
  }
  if (phase.name === "invalid-link" && phase.newer) {
    return {
      lead: "Ce lien est trop récent.",
      soft: "Cette page ne sait pas le lire.",
      // La page et ses scripts sont toujours relus à l'ouverture : recharger n'y changerait rien.
      body: "Rien n'a été ouvert. Il vient d'une version du service plus récente que celle-ci\u00a0: demandez un nouveau lien à la personne qui vous l'a envoyé.",
    };
  }
  if (phase.name === "invalid-link") {
    return {
      lead: "Ce lien est incomplet.",
      soft: "Une partie manque.",
      body: "Copiez à nouveau le lien en entier, jusqu'au dernier caractère, puis ouvrez-le.",
    };
  }
  switch (phase.reason) {
    case "opened":
      return {
        lead: "Ce secret a déjà été lu.",
        soft: "Il n'existe plus.",
        body: "Si ce n'est pas vous qui l'avez ouvert, prévenez la personne qui vous l'a envoyé\u00a0: quelqu'un d'autre a pu le lire avant vous.",
      };
    case "expired":
      return {
        lead: "Ce secret a expiré.",
        soft: "Personne ne l'a ouvert.",
        body: "Il a été effacé à son échéance, sans avoir été lu. Demandez à la personne qui vous l'a envoyé de créer un nouveau lien.",
      };
    case "attempts":
      return {
        lead: "Ce secret a été effacé.",
        soft: "Trop d'essais.",
        body: `Après ${projectConfig.limits.openAttempts}\u00a0phrases de passe fausses, il est effacé par précaution. Demandez à la personne qui vous l'a envoyé de créer un nouveau lien.`,
      };
    case "download-window":
      return {
        lead: "Le délai est passé.",
        soft: "Le fichier a été effacé.",
        body: `Un fichier ouvert doit être téléchargé dans les ${formatDuration(projectConfig.limits.downloadWindowSeconds)}. Demandez un nouveau lien à la personne qui vous l'a envoyé.`,
      };
    case "unknown":
      return {
        lead: "Ce lien ne mène à rien.",
        soft: "Il a pu être mal copié.",
        body: "Aucun secret ne correspond à cette adresse. Vérifiez que le lien est complet, ou demandez-en un nouveau.",
      };
  }
}
