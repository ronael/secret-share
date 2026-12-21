import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { CreateMode, CreateProblem } from "../store";

/** Les textes de la création, en français : la référence des autres langues. */
export function createFr(f: Format) {
  const { limits } = projectConfig;
  return {
    titles: { create: "Créer un secret", ready: "Le lien est prêt" },
    composer: {
      region: "Nouveau secret",
      lead: "Nouveau secret.",
      soft: "Il ne s'ouvrira qu'une fois.",
      modesLegend: "Ce que vous transmettez",
      modes: { text: "Texte", file: "Fichier" },
      /** Au-delà de la limite, l'arrondi afficherait « 64 Ko sur 64 Ko » : on dit ce qu'il faut retirer. */
      over: (excess: string) => `${excess} de trop`,
      usage: (used: string, limit: string) => `${used} sur ${limit}`,
      textLabel: "Secret à transmettre",
      textPlaceholder: "Mot de passe, clé d'accès, message… Collez-\u2060le ici.",
      file: {
        label: "Fichier à transmettre",
        title: "Déposez un fichier ici",
        hint: `ou cliquez pour le choisir · ${f.size(limits.fileMaxBytes)} au plus`,
        change: "Changer",
        remove: "Retirer le fichier",
      },
      ttl: "Expire dans",
      ttlHint: "S'il n'est pas ouvert d'ici là, il est effacé.",
      passphrase: "Phrase de passe",
      passphraseHint: "Une protection en plus, à donner autrement que par le lien.",
      passphrasePlaceholder: "Choisissez une phrase",
      reveal: "Afficher la phrase de passe",
      local: "Chiffré sur cet appareil avant l'envoi.",
      cancel: "Annuler",
      sending: "Envoi",
      encrypting: "Chiffrement…",
      submit: "Créer le lien",
    },
    /** Ce qu'on dit à la personne quand la création bloque, avec ce qu'elle peut faire. */
    problem(problem: CreateProblem, mode: CreateMode): string {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Écrivez d'abord le secret à transmettre." : "Choisissez d'abord un fichier.";
        case "text-too-long":
          return `Ce texte dépasse ${f.size(limits.textMaxBytes)}. Pour un contenu plus long, envoyez-\u2060le comme fichier.`;
        case "file-too-large":
          return `Ce fichier dépasse ${f.size(limits.fileMaxBytes)}, la taille maximale.`;
        case "passphrase-empty":
          return "Choisissez une phrase de passe, ou désactivez-la.";
        case "session-expired":
          return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
        case "rate-limited":
          return `Trop de secrets créés d'un coup depuis cette connexion\u00a0: au plus ${limits.creationsPerMinute} par minute. Réessayez dans une minute.`;
        case "daily-limit":
          return mode === "text" ? "Le service a reçu trop de secrets aujourd'hui. Réessayez demain." : "Le service ne prend plus de fichiers aujourd'hui. Réessayez demain.";
        case "network":
          return "L'envoi n'a pas abouti. Vérifiez votre connexion, puis réessayez.";
        case "server":
          return "Le serveur n'a pas pu enregistrer le secret. Réessayez dans un instant.";
      }
    },
    drop: {
      title: "Lâchez le fichier ici.",
      body: "Il sera chiffré sur cet appareil, son nom aussi.",
    },
    result: {
      lead: "Le lien est prêt.",
      soft: "À vous de l'envoyer.",
      oneTime: "Lien à usage unique",
      copy: "Copier le lien",
      copied: "Copié",
      copiedAnnouncement: "Lien copié.",
      selected: "Le lien est sélectionné. Copiez-\u2060le avec le raccourci du clavier.",
      share: "Partager",
      file: "Fichier",
      expires: "Expire",
      passphrase: "Phrase de passe",
      passphraseApart: "À donner à part, jamais avec le lien",
      passphraseNone: "Aucune",
      shownOnce: "Ce lien n'est affiché qu'ici. Copiez-\u2060le avant de quitter la page.",
      again: "Créer un autre secret",
    },
  };
}

export type CreateMessages = ReturnType<typeof createFr>;
