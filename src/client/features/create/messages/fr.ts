import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { CreateMode, CreateProblem } from "../store";
import { nextUtcDay } from "../../../../shared/day";

/** De quoi dire un problème : ce qu'on envoyait, et pour des fichiers, leur poids et celui qui est en cause. */
export interface ProblemContext {
  mode: CreateMode;
  /** Taille de ce qui partirait, archive comprise. */
  bytes: number;
  fileName: string;
}

/** Les textes de la création, en français : la référence des autres langues. */
export function createFr(f: Format) {
  const { limits } = projectConfig;
  return {
    titles: { create: "Créer un secret", ready: "Le lien est prêt" },
    composer: {
      region: "Nouveau secret",
      lead: "Créez un lien",
      soft: "qui ne sert qu'une fois.",
      modesLegend: "Ce que vous envoyez",
      modes: { text: "Texte", file: "Fichier" },
      /** Au-delà de la limite, l'arrondi afficherait « 64 Ko sur 64 Ko » : on dit ce qu'il faut retirer. */
      over: (excess: string) => `${excess} de trop`,
      usage: (used: string, limit: string) => `${used} sur ${limit}`,
      textLabel: "Secret à envoyer",
      textPlaceholder: "Mot de passe, identifiants, message… Écrivez ou collez ici.",
      file: {
        label: "Fichier à envoyer",
        title: "Déposez vos fichiers ici",
        hint: `ou cliquez pour les choisir · jusqu'à ${f.size(limits.fileMaxBytes)} en tout`,
        /** Sous le doigt, on ne dépose rien. */
        touchTitle: "Choisissez vos fichiers",
        touchHint: `Jusqu'à ${f.size(limits.fileMaxBytes)} en tout`,
        add: "Ajouter",
        remove: "Retirer le fichier",
        /** Plusieurs fichiers partent ensemble : c'est sous ce nom que le destinataire les recevra. */
        archiveName: (count: number) => `${count} fichiers.zip`,
        list: "Fichiers choisis",
        removeNamed: (name: string) => `Retirer ${name}`,
        /** Dit aux lecteurs d'écran à chaque ajout et à chaque retrait. */
        added: (count: number, name: string) => (count > 1 ? `${count} fichiers ajoutés.` : `${name} ajouté.`),
        removed: (name: string) => `${name} retiré.`,
        total(count: number, size: string): string {
          if (count === 0) return "Aucun fichier choisi.";
          return count === 1 ? `Un fichier, ${size}.` : `${count} fichiers, ${size} en tout.`;
        },
      },
      /** Un texte trop long pour partir tel quel : le bouton qui en fait un fichier, et le nom de ce fichier. */
      asFile: "L'envoyer comme fichier",
      asFileName: "secret.txt",
      ttl: "Lien valable",
      passphrase: "Phrase de passe",
      passphraseHint: "Facultative. Elle sera demandée à l'ouverture.",
      passphraseApart: "Donnez-\u2060la par téléphone, et ne l'envoyez pas avec le lien.",
      passphraseShort: `Une phrase courte se devine vite. Mettez au moins ${projectConfig.crypto.passphraseAdvisedLength}\u00a0caractères.`,
      /** Il partage le champ avec « Proposer », jusque sur le plus petit téléphone : très court. */
      passphrasePlaceholder: "À choisir",
      /** Dans le champ vide : une phrase tirée au hasard. */
      passphraseSuggest: "Proposer",
      passphraseSuggested: "Copiez-\u2060la ou notez-\u2060la avant de créer le lien. Après, elle ne s'affichera plus.",
      passphraseSuggestedAnnouncement: "Phrase de passe proposée, visible dans le champ.",
      passphraseCopy: "Copier",
      passphraseCopied: "Copiée",
      passphraseCopiedAnnouncement: "Phrase de passe copiée.",
      passphraseCopyRefused: "Votre navigateur a refusé la copie. La phrase est sélectionnée, copiez-\u2060la à la main.",
      reveal: "Afficher la phrase de passe",
      local: "Chiffré avant l'envoi, lisible une seule fois.",
      cancel: "Annuler",
      sending: "Envoi",
      waiting: "La connexion a lâché. L'envoi reprendra dès son retour.",
      encrypting: "Chiffrement…",
      submit: "Créer le lien",
      /** Le même bouton, pour répondre à une demande : le lien part tout seul vers qui l'attend. */
      submitAnswer: "Envoyer le secret",
    },
    /** Ce qu'on dit à la personne quand la création bloque, avec ce qu'elle peut faire. */
    problem(problem: CreateProblem, { mode, bytes, fileName }: ProblemContext): string {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Écrivez d'abord ce que vous voulez envoyer." : "Choisissez d'abord un fichier.";
        case "text-too-long":
          return `Ce texte dépasse ${f.size(limits.textMaxBytes)}, la taille maximale.`;
        case "file-too-large":
          return `Ce fichier dépasse ${f.size(limits.fileMaxBytes)}, la taille maximale.`;
        case "files-too-large":
          return `Ces fichiers font ${f.size(bytes)} en tout, et le maximum est ${f.size(limits.fileMaxBytes)}. Retirez-\u2060en ${f.size(bytes - limits.fileMaxBytes)}.`;
        case "too-many-files":
          return `Un lien peut contenir ${limits.archiveMaxFiles} fichiers au plus. Si vous en avez davantage, mettez-\u2060les d'abord dans une archive .zip.`;
        case "folder":
          return "On ne peut pas envoyer un dossier entier. Déposez les fichiers qu'il contient, ou compressez-\u2060le d'abord en .zip.";
        case "file-changed":
          return `«\u00a0${fileName}\u00a0» a changé, ou n'est plus à sa place. Retirez-\u2060le, puis choisissez-\u2060le de nouveau.`;
        case "passphrase-empty":
          return "Choisissez une phrase de passe, ou désactivez-\u2060la.";
        case "session-expired":
          return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
        case "blocked":
          return "Le service a bloqué votre connexion. Réessayez dans un moment, ou depuis une autre.";
        case "rate-limited":
          return `On ne peut pas créer plus de ${limits.creationsPerMinute} secrets par minute depuis une même connexion. Réessayez dans une minute.`;
        case "throttled":
          return "Il y a trop de trafic depuis votre connexion. Réessayez dans une minute.";
        case "daily-limit": {
          const reopens = f.deadline(nextUtcDay(Date.now()));
          return mode === "text"
            ? `Le service a reçu trop de secrets aujourd'hui. Réessayez ${reopens}.`
            : `Le service ne prend plus de fichiers pour l'instant. Réessayez ${reopens}.`;
        }
        case "line-limit":
          return `Trop de secrets créés aujourd'hui depuis cette connexion. Réessayez ${f.deadline(nextUtcDay(Date.now()))}, ou depuis une autre.`;
        case "quota":
          return `Le service a atteint sa limite du jour. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "L'envoi n'a pas abouti. Vérifiez votre connexion, puis réessayez.";
        case "server":
          return "Le serveur n'a pas pu enregistrer le secret. Réessayez dans un instant.";
      }
    },
    drop: {
      title: "Lâchez vos fichiers ici.",
      body: "Ils seront chiffrés sur cet appareil, leur nom aussi.",
      /** Des fichiers sont déjà choisis : on ajoute, on ne remplace pas. */
      more: {
        title: "Lâchez pour ajouter.",
        body: (count: number) => (count > 1 ? `Les ${count} fichiers déjà choisis restent.` : "Le fichier déjà choisi reste."),
      },
    },
    result: {
      lead: "Le lien est prêt",
      soft: "à être envoyé.",
      link: {
        label: "Lien à usage unique",
        qr: "QR code",
        qrLabel: "QR code du lien",
        qrHint: "Scannez-\u2060le avec l'appareil photo d'un téléphone. Il ouvre le secret, comme le lien, alors ne le montrez qu'à la bonne personne.",
        copy: "Copier le lien",
        copied: "Copié",
        copiedAnnouncement: "Lien copié.",
        share: "Partager",
      },
      copyRefused: "Votre navigateur a refusé la copie. Le lien est sélectionné, copiez-\u2060le à la main.",
      file: "Fichier",
      expires: "Expire",
      passphrase: "Phrase de passe",
      passphraseApart: "Donnez-\u2060la par téléphone",
      follow: "Suivi",
      followAction: "Voir s'il a été ouvert, ou l'effacer",
      shownOnce: "Le lien n'est affiché qu'ici. Copiez-\u2060le avant de quitter la page.",
      /** Une fois copié, le piège est de l'ouvrir soi-même pour vérifier. */
      dontTry: "N'ouvrez pas le lien pour l'essayer, il ne marche qu'une fois.",
      again: "Créer un autre secret",
    },
  };
}

export type CreateMessages = ReturnType<typeof createFr>;
