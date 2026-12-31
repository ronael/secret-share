import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { Clue } from "../photo/read-photo";
import type { CreateMode, CreateProblem } from "../store";
import { nextUtcDay } from "../../../../shared/day";

/** De quoi dire un problème : ce qu'on envoyait, et pour des fichiers, leur poids et celui qui est en cause. */
export interface ProblemContext {
  mode: CreateMode;
  /** Taille de ce qui partirait, archive comprise. */
  bytes: number;
  fileName: string;
  /** Combien de photos sont choisies. L'outil n'en lit aucune, et n'en dit rien. */
  photos?: number;
}

/** Les photos en cause : la seule choisie, une parmi d'autres, ou plusieurs. */
export type PhotosMeant = "only" | "one" | "several";

/** « où et quand elle a été prise, et avec quel appareil » : seulement ce que l'on a trouvé. */
function whatTheyTell(clues: ReadonlySet<Clue>, taken: string): string | null {
  const when = [...(clues.has("place") ? ["où"] : []), ...(clues.has("date") ? ["quand"] : [])].join(" et ");
  if (when === "") return clues.has("device") ? `avec quel appareil ${taken}` : null;
  return clues.has("device") ? `${when} ${taken}, et avec quel appareil` : `${when} ${taken}`;
}

/** Les textes de la création, en français : la référence des autres langues. */
export function createFr(f: Format) {
  const { limits } = projectConfig;
  return {
    titles: { create: "Créer un lien", ready: "Le lien est prêt" },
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
      /** Sous les fichiers, dès qu'il y a une photo parmi eux. */
      photos: {
        clean: "Retirer les informations cachées",
        /** Ce que la page a lu dans les photos choisies. */
        tells(meant: PhotosMeant, clues: ReadonlySet<Clue>): string {
          const several = meant === "several";
          const subject = { only: "Cette photo", one: "Une de ces photos", several: "Ces photos" }[meant];
          const told = whatTheyTell(clues, several ? "elles ont été prises" : "elle a été prise");
          // Une photo animée perd sa vidéo avec le reste.
          const film = clues.has("video") ? " Une courte vidéo s'y trouve aussi." : "";
          if (told !== null) return `${subject} ${several ? "disent" : "dit"} ${told}.${film}`;
          // On n'a pas su la lire : on ne dit pas ce qu'on ignore.
          const maybe = clues.size === 0 ? " peut-être" : "";
          return `${subject} ${several ? "contiennent" : "contient"}${maybe} des informations qui ne se voient pas.${film}`;
        },
        /** Un filigrane est demandé : la photo est redessinée, et n'emporte rien d'autre. */
        cleanAnyway: "Avec un filigrane, elles sont toujours retirées.",
        othersAsTheyAre: "Les autres fichiers partent tels quels.",
        watermark: "Filigrane",
        watermarkHint: "Un texte en travers de la photo, pour dire à qui elle est destinée.",
        watermarkHintSeveral: "Un texte en travers de chaque photo, pour dire à qui elle est destinée.",
        watermarkText: "Texte du filigrane",
        watermarkPlaceholder: "Copie pour l'agence Martin",
        /** Ce qu'il fait, et ce qu'il ne fait pas : personne ne doit s'y fier plus qu'il ne faut. */
        watermarkLimits: "Il se répète sur toute la photo. Il décourage de la réutiliser, sans l'empêcher.",
        othersUnmarked: "Les autres fichiers partent sans filigrane.",
        preview: "Aperçu de la photo avec son filigrane",
        previewSeveral: "Aperçu de la première photo avec son filigrane",
        cannotOpen: "Ce navigateur ne sait pas ouvrir cette photo, et ne pourra pas y poser de filigrane. Faites-⁠en une capture d'écran, et choisissez-⁠la à sa place.",
      },
      /** Un texte trop long pour partir tel quel : le bouton qui en fait un fichier, et le nom de ce fichier. */
      asFile: "L'envoyer comme fichier",
      asFileName: "secret.txt",
      ttl: "Lien valable",
      passphrase: "Phrase de passe",
      passphraseHint: "Facultative. Votre destinataire devra la taper pour ouvrir le secret.",
      passphraseApart: "Donnez-\u2060la par téléphone, et ne l'envoyez pas avec le lien.",
      passphraseShort: `Une phrase courte se devine vite. Mettez au moins ${projectConfig.crypto.passphraseAdvisedLength}\u00a0caractères.`,
      /** Il partage le champ avec « Générer », jusque sur le plus petit téléphone : très court. */
      passphrasePlaceholder: "À choisir",
      /** Dans le champ vide : une phrase tirée au hasard. */
      passphraseSuggest: "Générer",
      passphraseSuggested: "Copiez-\u2060la ou notez-\u2060la avant de créer le lien. Après, elle ne s'affichera plus.",
      passphraseSuggestedAnnouncement: "Une phrase de passe est écrite dans le champ.",
      passphraseCopy: "Copier",
      passphraseCopied: "Copiée",
      passphraseCopiedAnnouncement: "Phrase de passe copiée.",
      passphraseCopyRefused: "Votre navigateur a refusé la copie. La phrase est déjà sélectionnée. Pour la copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
      reveal: "Afficher la phrase de passe",
      local: "Chiffré avant l'envoi, lisible une seule fois.",
      cancel: "Annuler",
      /** Pendant qu'un filigrane se dessine, avant l'envoi. */
      preparing: "Préparation…",
      sending: "Envoi",
      waiting: "La connexion est coupée. L'envoi reprendra tout seul si elle revient dans la minute.",
      encrypting: "Chiffrement…",
      submit: "Créer le lien",
      /** Le même bouton, pour répondre à une demande : le lien part tout seul vers qui l'attend. */
      submitAnswer: "Envoyer le secret",
    },
    /** Ce qu'on dit à la personne quand la création bloque, avec ce qu'elle peut faire. */
    problem(problem: CreateProblem, { mode, bytes, fileName, photos = 0 }: ProblemContext): string {
      switch (problem) {
        case "empty":
          return mode === "text" ? "Écrivez ou collez d'abord ce que vous voulez envoyer." : "Choisissez d'abord un fichier.";
        case "text-too-long":
          return `Ce texte est trop long, la limite est de ${f.size(limits.textMaxBytes)}. Envoyez-\u2060le comme fichier.`;
        case "file-too-large":
          return `Ce fichier dépasse ${f.size(limits.fileMaxBytes)}, la taille maximale.`;
        case "files-too-large":
          return `Ces fichiers font ${f.size(bytes)} en tout, soit ${f.size(bytes - limits.fileMaxBytes)} de trop. Retirez-\u2060en un ou plusieurs.`;
        case "too-many-files":
          return `Un lien peut contenir ${limits.archiveMaxFiles} fichiers au plus. Si vous en avez davantage, mettez-\u2060les d'abord dans un fichier .zip.`;
        case "folder":
          return "On ne peut pas envoyer un dossier entier. Déposez les fichiers qu'il contient, ou compressez-\u2060le d'abord en .zip.";
        case "file-changed":
          return `«\u00a0${fileName}\u00a0» a changé, ou n'est plus à sa place. Retirez-\u2060le de la liste, puis ajoutez-\u2060le de nouveau.`;
        case "photo-not-cleaned": {
          // L'option vaut pour toutes les photos : la désactiver pour celle-là fait partir les autres telles quelles aussi.
          const off = photos > 1 ? "désactivez l'option\u00a0: toutes vos photos partiront alors avec leurs informations cachées" : "désactivez l'option pour l'envoyer tel quel";
          return `On n'a pas su retirer les informations cachées de «\u00a0${fileName}\u00a0». Retirez ce fichier de la liste, ou ${off}.`;
        }
        case "photo-hides-part":
          return `La photo «\u00a0${fileName}\u00a0» a été recadrée, mais la partie coupée est encore dans le fichier. Faites-\u2060en une capture d'écran, et choisissez-\u2060la à sa place.`;
        case "photo-not-stamped":
          return `Le filigrane n'a pas pu être posé sur « ${fileName} », et rien n'est parti. Essayez avec un autre navigateur, ou choisissez une capture d'écran de cette photo.`;
        case "stamped-too-large":
          return `Avec leur filigrane, ces photos dépassent ${f.size(limits.fileMaxBytes)} en tout. Retirez-⁠en une ou plusieurs.`;
        case "watermark-empty":
          return "Écrivez le texte du filigrane, ou désactivez cette option.";
        case "passphrase-empty":
          return "Écrivez une phrase de passe, ou désactivez cette option.";
        case "session-expired":
          return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
        case "blocked":
          return "Ce site bloque en ce moment les visites depuis votre connexion internet, pour se protéger des abus. Réessayez plus tard, ou depuis une autre connexion.";
        case "rate-limited":
          return `On ne peut pas créer plus de ${limits.creationsPerMinute} secrets ou demandes par minute depuis une même connexion internet. Attendez une minute, puis réessayez.`;
        case "throttled":
          return "Ce site a reçu trop de visites depuis votre connexion internet en peu de temps. Attendez une minute, puis réessayez.";
        case "daily-limit": {
          const again = `Vous pourrez réessayer ${f.deadline(nextUtcDay(Date.now()))}.`;
          // Un fichier peut être refusé quand un plus petit, ou un texte, passerait encore.
          return mode === "text"
            ? `L'envoi n'a pas abouti, car le service a atteint sa limite pour aujourd'hui. ${again}`
            : `Le service est trop près de sa limite du jour pour accepter cet envoi. ${again}`;
        }
        case "line-limit":
          return `Ce site limite ce que chaque connexion internet peut envoyer par jour, et la vôtre a atteint cette limite. Vous pourrez réessayer ${f.deadline(nextUtcDay(Date.now()))}, ou dès maintenant depuis une autre connexion.`;
        case "quota":
          return `Le service a reçu trop de visites aujourd'hui. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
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
        title: "Lâchez vos fichiers pour les ajouter.",
        body: (count: number) => (count > 1 ? `Les ${count} fichiers déjà choisis restent dans la liste.` : "Le fichier déjà choisi reste dans la liste."),
      },
    },
    result: {
      lead: "Le lien est prêt",
      soft: "à être envoyé.",
      link: {
        label: "Lien à usage unique",
        qr: "QR code",
        qrLabel: "QR code du lien",
        qrHint: "Votre destinataire peut le scanner avec son téléphone. Ce code ouvre le secret comme le lien, alors ne le montrez à personne d'autre.",
        copy: "Copier le lien",
        copied: "Copié",
        copiedAnnouncement: "Lien copié.",
        share: "Partager",
      },
      copyRefused: "Votre navigateur a refusé la copie. Le lien est déjà sélectionné. Pour le copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
      file: "Fichier",
      expires: "Expire",
      passphrase: "Phrase de passe",
      passphraseApart: "Donnez-\u2060la par téléphone",
      follow: "Suivi",
      followAction: "Voir si le secret a été ouvert, ou l'effacer",
      shownOnce: "Le lien n'est affiché qu'ici. Copiez-\u2060le avant de quitter la page.",
      /** Une fois copié, le piège est de l'ouvrir soi-même pour vérifier, ou de partir en perdant le suivi. */
      dontTry: "N'ouvrez pas le lien pour l'essayer, il ne marche qu'une fois. Le lien de suivi n'est affiché qu'ici.",
      again: "Envoyer un autre secret",
    },
  };
}

export type CreateMessages = ReturnType<typeof createFr>;
