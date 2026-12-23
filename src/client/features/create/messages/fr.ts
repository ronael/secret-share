import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { CreateMode, CreateProblem } from "../store";
import { nextUtcDay } from "../../../../shared/day";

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
        /** Sous le doigt, on ne dépose rien. */
        touchTitle: "Choisissez un fichier",
        touchHint: `${f.size(limits.fileMaxBytes)} au plus`,
        change: "Changer",
        remove: "Retirer le fichier",
      },
      /** Un texte trop long pour partir tel quel : le bouton qui en fait un fichier, et le nom de ce fichier. */
      asFile: "L'envoyer comme fichier",
      asFileName: "secret.txt",
      ttl: "Expire dans",
      passphrase: "Phrase de passe",
      passphraseHint: "Une protection en plus du lien.",
      passphraseApart: "Donnez-\u2060la autrement que par le lien\u00a0: de vive voix, par exemple.",
      passphraseShort: `Courte, elle se devine vite\u00a0: visez au moins ${projectConfig.crypto.passphraseAdvisedLength}\u00a0caractères.`,
      passphrasePlaceholder: "Choisissez-en une",
      /** Dans le champ vide : une phrase tirée au hasard. */
      passphraseSuggest: "Proposer",
      passphraseSuggested: "Notez-\u2060la ou copiez-\u2060la avant de créer le lien\u00a0: elle ne s'affichera plus.",
      passphraseSuggestedAnnouncement: "Phrase de passe proposée, visible dans le champ.",
      passphraseCopy: "Copier",
      passphraseCopied: "Copiée",
      passphraseCopiedAnnouncement: "Phrase de passe copiée.",
      passphraseCopyRefused: "Votre navigateur a refusé la copie. La phrase est sélectionnée\u00a0: copiez-\u2060la à la main.",
      reveal: "Afficher la phrase de passe",
      local: "Chiffré sur cet appareil avant l'envoi.",
      cancel: "Annuler",
      sending: "Envoi",
      waiting: "Connexion perdue. L'envoi reprendra dès son retour.",
      encrypting: "Chiffrement…",
      submit: "Créer le lien",
    },
    /** Ce qu'on dit à la personne quand la création bloque, avec ce qu'elle peut faire. */
    problem(problem: CreateProblem, mode: CreateMode): string {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Écrivez d'abord le secret à transmettre." : "Choisissez d'abord un fichier.";
        case "text-too-long":
          return `Ce texte dépasse ${f.size(limits.textMaxBytes)}, la taille maximale.`;
        case "file-too-large":
          return `Ce fichier dépasse ${f.size(limits.fileMaxBytes)}, la taille maximale.`;
        case "passphrase-empty":
          return "Choisissez une phrase de passe, ou désactivez-la.";
        case "session-expired":
          return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
        case "blocked":
          return "Le service a refusé cette demande. Réessayez dans un moment, ou depuis une autre connexion.";
        case "rate-limited":
          return `Trop de secrets créés d'un coup depuis cette connexion\u00a0: au plus ${limits.creationsPerMinute} par minute. Réessayez dans une minute.`;
        case "daily-limit": {
          const reopens = f.deadline(nextUtcDay(Date.now()));
          return mode === "text"
            ? `Le service a reçu trop de secrets aujourd'hui. Réessayez ${reopens}.`
            : `Le service ne prend plus de fichiers aujourd'hui. Réessayez ${reopens}.`;
        }
        case "quota":
          return `Le service a atteint sa limite de requêtes du jour. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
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
      link: {
        label: "Lien à usage unique",
        qr: "QR code",
        qrLabel: "QR code du lien",
        qrHint: "Scannez-\u2060le avec l'appareil photo d'un téléphone. Comme le lien, il ouvre le secret\u00a0: ne le montrez qu'à la bonne personne.",
        copy: "Copier le lien",
        copied: "Copié",
        copiedAnnouncement: "Lien copié.",
        share: "Partager",
      },
      copyRefused: "Votre navigateur a refusé la copie. Le lien est sélectionné\u00a0: copiez-\u2060le à la main.",
      file: "Fichier",
      expires: "Expire",
      passphrase: "Phrase de passe",
      passphraseApart: "À donner à part, jamais avec le lien",
      follow: "Suivi",
      followAction: "Voir s'il a été ouvert, ou l'effacer",
      shownOnce: "Le lien n'est affiché qu'ici. Copiez-\u2060le avant de quitter la page.",
      /** Une fois copié, le piège est de l'ouvrir soi-même pour vérifier. */
      dontTry: "N'ouvrez pas le lien pour l'essayer\u00a0: il ne marche qu'une fois.",
      again: "Créer un autre secret",
    },
  };
}

export type CreateMessages = ReturnType<typeof createFr>;
