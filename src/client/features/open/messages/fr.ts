import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { Mask, OpenPhase, PassphraseProblem } from "../store";
import type { ServiceProblem } from "../../../core/service-problem";
import { nextUtcDay } from "../../../../shared/day";
import { receiveWindowSeconds } from "../../../../shared/receive-window";
import type { SecretInfo } from "../../../../shared/secret-state";

export type EndPhase = Extract<OpenPhase, { name: "gone" | "corrupt" | "invalid-link" }>;

export interface EndCopy {
  lead: string;
  soft: string;
  body: string;
}

/** Les textes de l'ouverture d'un secret, en français : la référence des autres langues. */
export function openFr(f: Format) {
  const { limits, name } = projectConfig;
  return {
    titles: { sealed: "Vous avez reçu un secret", opened: "Secret ouvert" },
    /**
     * Chaque titre tient en deux lignes sur un ordinateur, dans chaque langue : les
     * étapes se remplacent sur place sans que l'écran saute. Sur un téléphone, le pli glisse.
     */
    headings: {
      sealed: { lead: "Vous avez reçu", soft: "un secret qui se lit une fois." },
      /** Le même pli, quand c'est la réponse à sa propre demande : « Pas encore de réponse. Elle arrivera ici. » vient de s'effacer. */
      answer: { lead: "La réponse est arrivée", soft: "et se lit une seule fois." },
      text: "Voici le secret.",
      downloading: { lead: "Le fichier se déchiffre", soft: "sur votre appareil." },
      failed: { lead: "Le fichier n'est pas arrivé.", soft: "Vous pouvez réessayer." },
      ready: "Le fichier est prêt.",
      /** Dit seulement quand le serveur l'a confirmé. */
      erased: "Notre copie est effacée.",
      toErase: "Notre copie sera effacée.",
    },
    sealed: {
      content: "Contenu chiffré",
      /** Ce que le pli annonce avant d'être ouvert. */
      label(info: SecretInfo): string {
        if (info.kind === "text") return "Texte chiffré";
        // Sous 1 Mo, la taille n'aide pas à décider d'un téléchargement : on la tait.
        return info.approxBytes < 1_000_000 ? "Fichier chiffré" : `Fichier chiffré, environ ${f.size(info.approxBytes)}`;
      },
      expires: (deadline: string) => `Expire ${deadline}`,
      passphrase: "Phrase de passe",
      passphraseHint: "La personne qui a envoyé le lien a dû vous la donner.",
      reveal: "Afficher la phrase de passe",
      whereFile: "Ouvrez-\u2060le sur l'appareil où vous voulez l'enregistrer.",
      whereText: "Ouvrez-\u2060le sur l'appareil où vous en avez besoin.",
      /** Dans le navigateur intégré d'une application, qui peut perdre un fichier téléchargé. */
      inApp: (platform: "ios" | "android") =>
        `Cette appli risque de perdre le fichier. Ouvrez plutôt le lien dans ${platform === "ios" ? "Safari" : "Chrome"}.`,
      /** Vu avant d'ouvrir. Un onglet privé d'un téléphone Android ne garde pas un gros fichier ; un disque plein non plus. */
      noRoom:
        "Ce fichier est trop gros pour cet onglet. Il n'a pas été ouvert, et le lien marche toujours. Si vous êtes en navigation privée, ouvrez ce lien dans un onglet normal. Sinon, libérez de la place sur l'appareil et réessayez.",
      open: "Ouvrir le secret",
      opening: "Ouverture…",
      passphraseProblem(problem: PassphraseProblem, attemptsLeft: number | null): string {
        if (problem === "passphrase-required") return "Tapez la phrase de passe qu'on vous a donnée.";
        if (attemptsLeft === null) return "Ce n'est pas la bonne phrase de passe.";
        return `Ce n'est pas la bonne phrase de passe. Il vous reste ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "essais" : "essai"}, puis le secret sera effacé.`;
      },
      /** `expiresAt` : l'échéance du secret, si le serveur l'a déjà donnée. Sans elle, rien ne dit qu'il attendra la réouverture. */
      serviceProblem(problem: ServiceProblem, expiresAt: number | null): string {
        switch (problem) {
          case "network":
            // La demande a pu arriver jusqu'au serveur : seule cette page peut alors recommencer.
            return "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez sans fermer cette page.";
          case "server":
            return "Le service a un problème. Réessayez dans un moment, sans fermer cette page.";
          case "throttled":
            return "Il y a trop de trafic depuis votre connexion. Rien n'a été ouvert. Réessayez dans une minute.";
          case "blocked":
            return "Le service a bloqué votre connexion. Rien n'a été ouvert. Réessayez dans un moment, ou depuis une autre connexion.";
          case "quota": {
            const reopening = nextUtcDay(Date.now());
            const when = f.deadline(reopening);
            if (expiresAt === null) return `Le service a atteint sa limite du jour. Revenez ${when}. Le secret sera encore là, sauf s'il expire avant.`;
            if (expiresAt > reopening) return `Le service a atteint sa limite du jour. Le secret est toujours là, revenez ${when}.`;
            return `Le service a atteint sa limite du jour. Il rouvre ${when}, et ce secret aura expiré avant. Prévenez la personne qui vous l'a envoyé.`;
          }
        }
      },
    },
    /** Sous le pli fermé, replié : pour qui ne connaît pas le service. « {address} » marque l'adresse du site. */
    help: {
      question: "C'est quoi ce lien\u00a0?",
      intro: `Quelqu'un vous a envoyé un texte ou un fichier par ${name.display}. Il est chiffré, et nous ne pouvons pas le lire, parce que la clé est dans votre lien.`,
      points: [
        {
          term: "Nous ne savons pas qui l'a envoyé",
          text: "N'importe qui peut créer un lien comme celui-\u2060ci. Si vous n'attendiez rien, appelez d'abord la personne pour savoir si c'est bien elle.",
        },
        {
          term: "Il ne s'ouvre qu'une fois",
          text: "Si quelqu'un l'a ouvert avant vous, cette page vous le dira. Prévenez alors la personne qui vous l'a envoyé. Elle peut voir que le secret a été ouvert, mais pas par qui.",
        },
        {
          term: "Vérifiez l'adresse",
          text: "Elle commence par {address}. Pour lire un secret, vous n'avez jamais à vous connecter, ni à donner vos coordonnées.",
        },
      ],
    },
    /** La même place, sous la réponse à sa propre demande. */
    answerHelp: {
      question: "Qui a répondu\u00a0?",
      intro: "Nous ne le savons pas. Toute personne qui avait le lien a pu répondre, et seule la première réponse est gardée.",
      points: [
        {
          term: "Si vous avez un doute, appelez",
          text: "Demandez à la personne si c'est bien elle qui a répondu. Si la réponse contient un numéro de compte bancaire, appelez toujours la personne, au numéro que vous aviez déjà.",
        },
        {
          term: "Si ce n'était pas elle",
          text: "Quelqu'un d'autre a eu votre lien et a répondu à sa place. Ne vous servez pas de cette réponse. Créez une nouvelle demande, et envoyez-\u2060la autrement.",
        },
      ],
    },
    /** Ce que dit le pli une fois ouvert, pour un texte comme pour un fichier. */
    decrypted: "Déchiffré sur cet appareil",
    text: {
      /** Nom du texte pour un lecteur d'écran, quand il défile. */
      region: "Secret déchiffré",
      hide: "Masquer",
      /** Le secret n'est plus affiché : on dit pourquoi, surtout au retour sur la page. */
      hidden: { asked: "Secret masqué", away: "Masqué pendant votre absence", copied: "Copié, puis masqué" } satisfies Record<Mask, string>,
      show: "Afficher le secret",
      onlyHere: "Il n'est plus lisible que sur cette page. Copiez-\u2060le avant de la fermer.",
      // Copié, le secret reste dans le presse-papiers (et dans son historique, s'il y en a un).
      clipboard: "Il reste dans le presse-papiers. Quand vous l'aurez collé, copiez autre chose pour le remplacer.",
      copy: "Copier le secret",
      copied: "Copié",
      copiedAnnouncement: "Secret copié.",
      /** Au bout de chaque ligne : ce que copie le bouton, sans jamais dire la valeur. */
      copyValue: (label: string) => `Copier la valeur de «\u00a0${label}\u00a0»`,
      copyLine: (rank: number) => `Copier la ligne ${rank}`,
      /** Le secret entier, ou une seule ligne. */
      copyRefused: "Votre navigateur a refusé la copie. Le texte est sélectionné, copiez-\u2060le à la main.",
    },
    file: {
      encrypted: "Nom et taille exacte chiffrés",
      /** `size` : la taille chiffrée du fichier, qui allonge le délai. */
      failed: (size: number) =>
        `Le téléchargement s'est arrêté en route. Gardez cette page ouverte et réessayez. Vous avez ${f.duration(receiveWindowSeconds(size))} à partir de l'ouverture du secret.`,
      /** Le secret est ouvert, mais l'appareil n'a pas pu garder le fichier. */
      noRoom: (size: number) =>
        `Cet onglet n'a pas la place de garder le fichier. Fermez d'autres onglets, puis réessayez ici. Vous avez ${f.duration(receiveWindowSeconds(size))} à partir de l'ouverture du secret. Si rien n'y fait, demandez un nouveau lien et ouvrez-\u2060le dans un onglet normal, pas en navigation privée.`,
      risky: "Ce type de fichier peut être dangereux. Ne l'ouvrez que si vous l'attendiez.",
      riskyInside: (extension: string) => `Cette archive contient un type de fichier qui peut être dangereux (.${extension}). Ne l'ouvrez que si vous l'attendiez.`,
      unreadable: "Nous ne pouvons pas voir tout ce que contient cette archive. Ne l'ouvrez que si vous l'attendiez.",
      onlyHere: "Il n'est plus lisible que sur cet appareil. Enregistrez-\u2060le avant de fermer la page.",
      notSaved: "Rien n'est enregistré tant que vous ne le demandez pas.",
      retry: "Réessayer",
      decrypting: "Déchiffrement",
      save: "Enregistrer le fichier",
      started: "Téléchargement lancé",
      shared: "C'est fait",
      check: "Vérifiez qu'il est bien dans vos téléchargements avant de fermer la page.",
      checkShared: "Vérifiez qu'il est bien là où vous l'avez mis avant de fermer la page.",
    },
    discover: `À propos de ${name.display}`,
    /**
     * Ce qu'on dit quand il n'y a plus rien à ouvrir, et ce que la personne peut faire.
     * Chaque titre tient en deux lignes sur un ordinateur : l'écran ne saute pas.
     */
    end(phase: EndPhase): EndCopy {
      if (phase.name === "corrupt") {
        return {
          lead: "Ce secret est illisible.",
          soft: "Il a pu être modifié.",
          body: "Votre appareil n'a pas réussi à le déchiffrer avec ce lien. Demandez-\u2060en un nouveau à la personne qui vous l'a envoyé.",
        };
      }
      if (phase.name === "invalid-link") {
        switch (phase.reason) {
          case "newer":
            return {
              lead: "Ce lien est trop récent",
              soft: "pour cette page.",
              // La page et ses scripts sont toujours relus à l'ouverture : recharger n'y changerait rien.
              body: "Il vient d'une version plus récente du service. Rien n'a été ouvert. Demandez un nouveau lien à la personne qui vous l'a envoyé.",
            };
          case "damaged":
            return {
              lead: "Ce lien est abîmé.",
              soft: "Il a dû être mal copié.",
              body: "Rien n'a été ouvert. Copiez à nouveau le lien en entier, jusqu'au dernier caractère, depuis le message d'origine, puis ouvrez-\u2060le.",
            };
          case "exposed":
            return {
              lead: "Ce lien n'est plus sûr.",
              soft: "Une appli l'a modifié.",
              body: "En le modifiant, elle nous a envoyé la clé qu'il contient. Le secret n'a pas été ouvert. Par prudence, demandez un nouveau lien à la personne qui vous l'a envoyé. Demandez-\u2060lui aussi d'effacer le premier secret avec son lien de suivi, car quelqu'un d'autre pourrait encore l'ouvrir. Si c'est un mot de passe, elle devrait aussi le changer.",
            };
          case "refused":
            return {
              lead: "Ce lien ne marche pas",
              soft: "et rien n'a été ouvert.",
              body: "Nous ne le reconnaissons pas, sans doute parce qu'il a été modifié en route. Le secret est toujours là. Demandez à la personne qui vous l'a envoyé de vous renvoyer le lien tel quel.",
            };
        }
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "Ce lien a déjà servi",
            soft: "et ne marche plus.",
            body: "Si ce n'est pas vous qui l'avez ouvert, prévenez la personne qui vous l'a envoyé, car quelqu'un d'autre a peut-\u2060être lu le secret.",
          };
        case "expired":
          return {
            lead: "Ce secret a expiré",
            soft: "sans avoir été ouvert.",
            body: "Il a été effacé à la date prévue. Demandez un nouveau lien à la personne qui vous l'a envoyé.",
          };
        case "attempts":
          return {
            lead: "Ce secret a été effacé",
            soft: "sans avoir été lu.",
            body: `Nous effaçons un secret après ${limits.openAttempts}\u00a0erreurs sur la phrase de passe, ou quand quelqu'un nous le signale. Si vous connaissez la personne qui vous l'a envoyé, demandez-\u2060lui un nouveau lien. Si ces erreurs ne venaient pas de vous, dites-\u2060le-\u2060lui aussi, car quelqu'un d'autre a peut-\u2060être eu le lien.`,
          };
        case "withdrawn":
          return {
            lead: "Ce secret a été retiré",
            soft: "avant d'être ouvert.",
            body: "La personne qui vous l'a envoyé l'a effacé avant qu'il soit lu. Si vous l'attendiez, demandez-\u2060lui un nouveau lien.",
          };
        case "unreceived":
          return {
            lead: "Le secret a été effacé",
            soft: "avant d'arriver.",
            body: `Vous l'avez ouvert, mais votre appareil n'a pas pu le recevoir en entier à temps. Personne d'autre ne l'a lu. Demandez un nouveau lien à la personne qui vous l'a envoyé. Si votre connexion est lente, ouvrez-\u2060le depuis une meilleure.`,
          };
        case "unknown":
          return {
            lead: "Ce lien ne mène à rien.",
            soft: "Il a pu être mal copié.",
            body: "Nous ne trouvons aucun secret à cette adresse. Le lien est peut-\u2060être incomplet ou trop ancien. Vérifiez-\u2060le, ou demandez-\u2060en un nouveau.",
          };
      }
    },
  };
}

export type OpenMessages = ReturnType<typeof openFr>;
