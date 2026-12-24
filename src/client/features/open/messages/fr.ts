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
    titles: { sealed: "Un secret vous attend", opened: "Secret ouvert" },
    /**
     * Chaque titre tient en deux lignes sur un ordinateur, dans chaque langue : les
     * étapes se remplacent sur place sans que l'écran saute. Sur un téléphone, le pli glisse.
     */
    headings: {
      sealed: { lead: "Un secret vous attend.", soft: "Il s'effacera une fois lu." },
      /** Le même pli, quand c'est la réponse à sa propre demande : « Pas encore de réponse. Elle arrivera ici. » vient de s'effacer. */
      answer: { lead: "La réponse est arrivée.", soft: "Lisible une seule fois." },
      text: "Voici le secret.",
      downloading: { lead: "Le fichier se déchiffre.", soft: "Ici, sur cet appareil." },
      failed: { lead: "Fichier non reçu.", soft: "Vous pouvez réessayer." },
      ready: "Le fichier est prêt.",
      /** Dit seulement quand le serveur l'a confirmé. */
      erased: "Le serveur l'a effacé.",
      toErase: "Le serveur l'effacera.",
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
      passphraseHint: "L'expéditeur vous l'a donnée à part.",
      reveal: "Afficher la phrase de passe",
      whereFile: "Ouvrez-le sur l'appareil où vous voulez l'enregistrer.",
      whereText: "Ouvrez-le sur l'appareil où vous en avez besoin.",
      /** Dans le navigateur intégré d'une application, qui peut perdre un fichier téléchargé. */
      inApp: (platform: "ios" | "android") =>
        `Ce navigateur intégré peut perdre le fichier\u00a0: ouvrez le lien dans ${platform === "ios" ? "Safari" : "Chrome"}.`,
      open: "Ouvrir le secret",
      opening: "Ouverture…",
      passphraseProblem(problem: PassphraseProblem, attemptsLeft: number | null): string {
        if (problem === "passphrase-required") return "Saisissez la phrase de passe que l'expéditeur vous a donnée.";
        if (attemptsLeft === null) return "Cette phrase de passe ne convient pas.";
        return `Cette phrase de passe ne convient pas. Encore ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "essais" : "essai"}, puis le secret sera effacé.`;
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
            return "Trop de demandes d'un coup depuis cette connexion. Rien n'a été ouvert\u00a0: réessayez dans une minute.";
          case "blocked":
            return "Le service a refusé cette demande. Rien n'a été ouvert\u00a0: réessayez dans un moment, ou depuis une autre connexion.";
          case "quota": {
            const reopening = nextUtcDay(Date.now());
            const when = f.deadline(reopening);
            if (expiresAt === null) return `Le service a atteint sa limite du jour. Revenez ${when}\u00a0: le secret attend, sauf s'il expire avant.`;
            if (expiresAt > reopening) return `Le service a atteint sa limite du jour. Le secret attend toujours\u00a0: revenez ${when}.`;
            return `Le service a atteint sa limite du jour. Il rouvre ${when}, trop tard pour ce secret\u00a0: prévenez la personne qui vous l'a envoyé.`;
          }
        }
      },
    },
    /** Sous le pli fermé, replié : pour qui ne connaît pas le service. « {address} » marque l'adresse du site. */
    help: {
      question: "C'est quoi ce lien\u00a0?",
      intro: `Quelqu'un vous a envoyé un secret par ${name.display}. Tant que vous ne l'ouvrez pas, personne ne peut le lire, pas même le service.`,
      points: [
        {
          term: "L'expéditeur n'est pas vérifié",
          text: "Le service ne sait pas qui a créé ce lien. Si vous n'attendiez rien, demandez à la personne, par un autre moyen, avant de l'ouvrir.",
        },
        {
          term: "Il ne s'ouvre qu'une fois",
          text: "Si quelqu'un l'a ouvert avant vous, cette page vous le dira\u00a0: prévenez alors l'expéditeur. Lui peut voir que le secret a été ouvert, pas par qui.",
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
      intro: "Le service ne le sait pas. Toute personne qui avait le lien que vous avez envoyé pouvait répondre, une seule fois.",
      points: [
        {
          term: "Au moindre doute, appelez",
          text: "Demandez à la personne si c'est bien elle qui a répondu. Pour un numéro de compte bancaire, faites-\u2060le toujours, à un numéro de téléphone que vous aviez déjà.",
        },
        {
          term: "Si ce n'était pas elle",
          text: "Quelqu'un d'autre a vu passer votre lien. Il n'a rien pu lire, mais ne vous fiez pas à ce qu'il a écrit\u00a0: créez une nouvelle demande, et envoyez-\u2060la autrement.",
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
      clipboard: "Une fois collé, copiez autre chose pour l'effacer du presse-papiers.",
      copy: "Copier le secret",
      copied: "Copié",
      copiedAnnouncement: "Secret copié.",
      /** Au bout de chaque ligne : ce que copie le bouton, sans jamais dire la valeur. */
      copyValue: (label: string) => `Copier la valeur de «\u00a0${label}\u00a0»`,
      copyLine: (rank: number) => `Copier la ligne ${rank}`,
      /** Le secret entier, ou une seule ligne. */
      copyRefused: "Votre navigateur a refusé la copie. Le texte est sélectionné\u00a0: copiez-\u2060le à la main.",
    },
    file: {
      encrypted: "Nom et taille chiffrés",
      /** `size` : la taille chiffrée du fichier, qui allonge le délai. */
      failed: (size: number) =>
        `Le téléchargement s'est arrêté en route. Vous avez ${f.duration(receiveWindowSeconds(size))} après l'ouverture pour réessayer, sans fermer cette page.`,
      risky: "Ce type de fichier peut être dangereux. Ne l'ouvrez que si vous l'attendiez.",
      riskyInside: (extension: string) => `Cette archive contient un type de fichier qui peut être dangereux (.${extension}). Ne l'ouvrez que si vous l'attendiez.`,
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
    discover: `Découvrir ${name.display}`,
    /**
     * Ce qu'on dit quand il n'y a plus rien à ouvrir, et ce que la personne peut faire.
     * Chaque titre tient en deux lignes sur un ordinateur : l'écran ne saute pas.
     */
    end(phase: EndPhase): EndCopy {
      if (phase.name === "corrupt") {
        return {
          lead: "Ce secret est illisible.",
          soft: "Il a pu être modifié.",
          body: "Son contenu ne correspond plus au lien\u00a0: le déchiffrement a échoué. Demandez un nouveau lien à la personne qui vous l'a envoyé.",
        };
      }
      if (phase.name === "invalid-link") {
        switch (phase.reason) {
          case "newer":
            return {
              lead: "Ce lien est trop récent.",
              soft: "Impossible à lire ici.",
              // La page et ses scripts sont toujours relus à l'ouverture : recharger n'y changerait rien.
              body: "Rien n'a été ouvert. Il vient d'une version du service plus récente que celle-ci\u00a0: demandez un nouveau lien à la personne qui vous l'a envoyé.",
            };
          case "damaged":
            return {
              lead: "Ce lien est abîmé.",
              soft: "Il a mal été copié.",
              body: "Rien n'a été ouvert. Copiez à nouveau le lien en entier, jusqu'au dernier caractère, depuis le message d'origine, puis ouvrez-\u2060le.",
            };
          case "exposed":
            return {
              lead: "Ce lien n'est plus sûr.",
              soft: "Une application l'a modifié.",
              body: "En le récrivant, elle a envoyé sa clé au serveur avec l'adresse. Rien n'a été ouvert. Par prudence, demandez un nouveau lien à la personne qui vous l'a envoyé, et un nouveau secret si c'est un mot de passe.",
            };
          case "refused":
            return {
              lead: "Ce lien ne correspond pas.",
              soft: "Rien n'a été lu.",
              body: "Le serveur ne le reconnaît pas\u00a0: il a sans doute été modifié en route. Le secret attend toujours. Demandez à la personne qui vous l'a envoyé de vous le renvoyer tel quel.",
            };
        }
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
            body: `Après ${limits.openAttempts}\u00a0essais ratés, il s'efface par précaution, sans avoir été lu. Demandez un nouveau lien à la personne qui vous l'a envoyé. Si ces essais ne viennent pas de vous, dites-\u2060le-\u2060lui aussi\u00a0: quelqu'un d'autre a eu le lien.`,
          };
        case "withdrawn":
          return {
            lead: "Ce secret a été repris.",
            soft: "Personne ne l'a ouvert.",
            body: "La personne qui vous l'a envoyé l'a effacé avant qu'il soit lu. Si vous l'attendiez, demandez-\u2060lui un nouveau lien.",
          };
        case "unreceived":
          return {
            lead: "Le délai est passé.",
            soft: "Le secret a été effacé.",
            body: `Vous l'avez ouvert, mais il n'est pas arrivé en entier dans le temps prévu pour le recevoir. Personne d'autre ne l'a lu. Demandez un nouveau lien à la personne qui vous l'a envoyé. Si votre connexion est lente, ouvrez-\u2060le depuis une meilleure.`,
          };
        case "unknown":
          return {
            lead: "Ce lien ne mène à rien.",
            soft: "Il a pu être mal copié.",
            body: "Aucun secret ne correspond à cette adresse. Le lien est peut-être incomplet, ou trop ancien\u00a0: vérifiez-le, ou demandez-en un nouveau.",
          };
      }
    },
  };
}

export type OpenMessages = ReturnType<typeof openFr>;
