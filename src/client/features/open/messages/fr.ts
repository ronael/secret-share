import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";
import type { Mask, OpenPhase, PassphraseProblem } from "../store";
import type { ServiceProblem } from "../../../core/service-problem";
import { nextUtcDay } from "../../../../shared/day";
import { receiveWindowSeconds } from "../../../../shared/receive-window";
import type { SecretInfo } from "../../../../shared/secret-state";

export type EndPhase = Extract<OpenPhase, { name: "gone" | "corrupt" | "invalid-link" }>;

/**
 * D'où vient ce qu'on ouvre. « sent » : d'un lien que quelqu'un a envoyé. « asked » : c'est la réponse à sa
 * propre demande. « asked-here » : cette réponse ne s'ouvrira que dans cet onglet, car on n'a rien gardé
 * pour la retrouver ailleurs. Qui a fait une demande n'a pas reçu de lien : on ne lui dit pas d'en réclamer un.
 */
export type Source = "sent" | "asked" | "asked-here";

export interface EndCopy {
  lead: string;
  soft: string;
  body: string;
}

/** Les textes de l'ouverture d'un secret, en français : la référence des autres langues. */
export function openFr(f: Format) {
  const { limits, name } = projectConfig;
  return {
    titles: { sealed: "On vous a envoyé un secret", opened: "Secret ouvert" },
    /**
     * Chaque titre tient en deux lignes sur un ordinateur, dans chaque langue : les
     * étapes se remplacent sur place sans que l'écran saute. Sur un téléphone, le pli glisse.
     */
    headings: {
      sealed: { lead: "On vous a envoyé un secret.", soft: "Il ne s'ouvre qu'une fois." },
      /** Le même pli, quand c'est la réponse à sa propre demande : « Pas encore de réponse. Elle arrivera ici. » vient de s'effacer. */
      answer: { lead: "La réponse est arrivée.", soft: "Elle ne s'ouvre qu'une fois." },
      text: "Voici le secret.",
      downloading: { lead: "Le fichier se déchiffre", soft: "sur votre appareil." },
      failed: { lead: "Le fichier n'est pas arrivé.", soft: "Vous pouvez réessayer." },
      /** Il est arrivé, mais l'appareil n'a pas pu le garder. */
      noRoom: { lead: "Il manque de la place", soft: "pour garder le fichier." },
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
      /** Où l'ouvrir : le secret ne sera ensuite lisible que là. */
      where(kind: SecretInfo["kind"], source: Source): string {
        if (source === "asked-here") return "Elle ne s'ouvre que dans cet onglet, alors ne le fermez pas.";
        const place = kind === "file" ? "l'appareil où vous voulez l'enregistrer" : "l'appareil où vous en avez besoin";
        return `${source === "sent" ? "Ouvrez-\u2060le" : "Ouvrez-\u2060la"} sur ${place}.`;
      },
      /** Dans le navigateur intégré d'une application, qui peut perdre un fichier téléchargé. */
      inApp(platform: "ios" | "android", source: Source): string {
        const browser = platform === "ios" ? "Safari" : "Chrome";
        switch (source) {
          case "sent":
            return `Cette appli risque de perdre le fichier. Ouvrez plutôt le lien dans ${browser}.`;
          case "asked":
            return `Cette appli risque de perdre le fichier. Rouvrez plutôt votre demande dans ${browser}.`;
          case "asked-here":
            return `Cette appli risque de perdre le fichier. Faites plutôt une nouvelle demande dans ${browser}.`;
        }
      },
      /** Vu avant d'ouvrir. Un onglet privé d'un téléphone Android ne garde pas un gros fichier ; un disque plein non plus. */
      noRoom(source: Source): string {
        switch (source) {
          case "sent":
            return "Ce fichier est trop gros pour cet onglet. Il n'a pas été ouvert, et le lien marche toujours. Si vous êtes en navigation privée, ouvrez ce lien dans un onglet normal. Sinon, libérez de la place sur l'appareil et réessayez.";
          case "asked":
            return "Ce fichier est trop gros pour cet onglet. Il n'a pas été ouvert, et la réponse attend toujours. Si vous êtes en navigation privée, rouvrez votre demande dans un onglet normal. Sinon, libérez de la place sur l'appareil et réessayez.";
          case "asked-here":
            return "Ce fichier est trop gros pour cet onglet. Il n'a pas été ouvert, mais cette réponse ne s'ouvre qu'ici. Libérez de la place sur l'appareil et réessayez. Si rien n'y fait, créez une nouvelle demande dans un onglet normal.";
        }
      },
      open: "Ouvrir le secret",
      opening: "Ouverture…",
      passphraseProblem(problem: PassphraseProblem, attemptsLeft: number | null): string {
        if (problem === "passphrase-required") return "Tapez la phrase de passe qu'on vous a donnée.";
        if (attemptsLeft === null) return "Ce n'est pas la bonne phrase de passe.";
        return `Ce n'est pas la bonne phrase de passe. Il vous reste ${attemptsLeft}\u00a0${attemptsLeft > 1 ? "essais" : "essai"}, puis le secret sera effacé.`;
      },
      /**
       * `expiresAt` : l'échéance du secret, si le serveur l'a déjà donnée. Sans elle, rien ne dit qu'il attendra la
       * réouverture. `lostTry` : un essai d'avant l'a peut-être ouvert ; on ne promet plus qu'il attend, et cette page
       * est la seule à pouvoir encore le recevoir.
       */
      serviceProblem(problem: ServiceProblem, expiresAt: number | null, lostTry: boolean): string {
        switch (problem) {
          case "network":
            // La demande a pu arriver jusqu'au serveur : seule cette page peut alors recommencer.
            return "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez sans fermer cette page.";
          case "server":
            return "Le service a un problème. Réessayez dans un moment, sans fermer cette page.";
          case "throttled":
            return `Ce site a reçu trop de visites depuis votre connexion internet en peu de temps. ${lostTry ? "Attendez une minute, puis réessayez sans fermer cette page." : "Rien n'a été ouvert. Attendez une minute, puis réessayez."}`;
          case "blocked":
            return `Ce site bloque en ce moment les visites depuis votre connexion internet, pour se protéger des abus. ${lostTry ? "Réessayez plus tard ou depuis une autre connexion, sans fermer cette page." : "Rien n'a été ouvert. Réessayez plus tard, ou depuis une autre connexion."}`;
          case "quota": {
            const reopening = nextUtcDay(Date.now());
            const reopens = `Le service a reçu trop de visites aujourd'hui. Il rouvre ${f.deadline(reopening)}`;
            if (expiresAt !== null && expiresAt <= reopening) return `${reopens}, et ce secret aura expiré avant. Prévenez la personne qui vous l'a envoyé.`;
            if (lostTry) return `${reopens}. Gardez cette page ouverte, et réessayez à ce moment-\u2060là. Si le secret n'est plus là, demandez à la personne de l'envoyer à nouveau.`;
            if (expiresAt === null) return `${reopens}. Rien n'a été ouvert. Vous pourrez ouvrir le secret à ce moment-\u2060là, sauf s'il expire avant.`;
            return `${reopens}. Le secret est toujours là, et vous pourrez l'ouvrir à ce moment-\u2060là.`;
          }
        }
      },
    },
    /** Sous le pli fermé, replié : pour qui ne connaît pas le service. « {address} » marque l'adresse du site. */
    help: {
      question: "C'est quoi ce lien\u00a0?",
      intro: `Quelqu'un vous a envoyé un texte ou un fichier avec ${name.display}. Il est chiffré, et seul votre lien peut l'ouvrir, donc nous ne pouvons pas le lire.`,
      points: [
        {
          term: "Nous ne savons pas qui l'a envoyé",
          text: "N'importe qui peut créer un lien comme celui-\u2060ci. Si vous n'attendiez rien, appelez d'abord la personne qui semble vous l'avoir envoyé, pour savoir si c'est bien elle.",
        },
        {
          term: "Il ne s'ouvre qu'une fois",
          text: "Si quelqu'un l'a ouvert avant vous, cette page vous le dira. Prévenez alors la personne qui vous l'a envoyé. Elle peut voir que le secret a été ouvert, mais pas par qui.",
        },
        {
          term: "Vérifiez l'adresse",
          text: "L'adresse de cette page doit commencer par {address}. Pour lire un secret, vous n'avez jamais à vous connecter, ni à donner vos coordonnées.",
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
      clipboard: "Une fois le secret collé, copiez autre chose pour qu'il ne reste pas dans le presse-papiers.",
      copy: "Copier le secret",
      copied: "Copié",
      copiedAnnouncement: "Secret copié.",
      /** Au bout de chaque ligne : ce que copie le bouton, sans jamais dire la valeur. */
      copyValue: (label: string) => `Copier la valeur de «\u00a0${label}\u00a0»`,
      copyLine: (rank: number) => `Copier la ligne ${rank}`,
      /** Le secret entier, ou une seule ligne. */
      copyRefused: "Votre navigateur a refusé la copie. Le texte est déjà sélectionné. Pour le copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
    },
    file: {
      /** Sous le bruit qui tient la place du nom, avant que le premier morceau n'arrive. */
      encrypted: "Son nom est encore chiffré",
      /** `size` : la taille chiffrée du fichier, qui allonge le délai. */
      failed: (size: number) =>
        `Le téléchargement s'est arrêté en route. Réessayez sans fermer cette page. Vous avez ${f.duration(receiveWindowSeconds(size))} à partir du moment où vous avez ouvert le secret.`,
      /** Le secret est ouvert, mais l'appareil n'a pas pu garder le fichier. */
      noRoom(size: number, source: Source): string {
        const last = source === "sent" ? "demandez un nouveau lien et ouvrez-\u2060le" : "créez une nouvelle demande";
        return `Il n'y a pas assez de place dans cet onglet pour garder le fichier. Fermez d'autres onglets, puis réessayez ici. Vous avez ${f.duration(receiveWindowSeconds(size))} à partir du moment où vous avez ouvert le secret. Si rien n'y fait, ${last} dans un onglet normal, pas en navigation privée.`;
      },
      risky: "Ce type de fichier peut être dangereux. Ne l'ouvrez que si vous l'attendiez.",
      riskyInside: (extension: string) => `Ce fichier compressé contient un type de fichier qui peut être dangereux (.${extension}). Ne l'ouvrez que si vous l'attendiez.`,
      unreadable: "Cette page ne peut pas voir tout ce que contient ce fichier compressé. Ne l'ouvrez que si vous l'attendiez.",
      onlyHere: "Il n'est plus lisible que sur cette page. Enregistrez-\u2060le avant de la fermer.",
      notSaved: "Le fichier n'est pas encore enregistré sur votre appareil.",
      retry: "Réessayer",
      decrypting: "Déchiffrement",
      save: "Enregistrer le fichier",
      started: "Téléchargement lancé",
      shared: "C'est fait",
      check: "Avant de fermer la page, vérifiez que le fichier est bien dans vos téléchargements.",
      checkShared: "Avant de fermer la page, vérifiez que le fichier est bien là où vous l'avez enregistré.",
    },
    discover: `À propos de ${name.display}`,
    /** La réponse à sa propre demande ne s'ouvrira plus : le bouton pour la refaire. */
    anotherRequest: "Créer une nouvelle demande",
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
              lead: "Cette page ne sait pas",
              soft: "ouvrir ce lien.",
              // La page et ses scripts sont toujours relus à l'ouverture : recharger n'y changerait rien.
              body: "Il a été créé par une version plus récente du site. Rien n'a été ouvert. Demandez un nouveau lien à la personne qui vous l'a envoyé.",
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
              soft: "Il a été modifié en route.",
              body: "Une messagerie ou une autre application l'a modifié. À cause de cela, nous avons reçu la clé qui permet de lire le secret, alors que nous ne devrions jamais l'avoir. Rien n'a été ouvert. Par prudence, demandez un nouveau lien à la personne qui vous l'a envoyé. Demandez-\u2060lui aussi d'effacer ce secret avec son lien de suivi, car quelqu'un d'autre pourrait encore l'ouvrir. Si c'est un mot de passe, elle devrait aussi le changer.",
            };
          case "refused":
            return {
              lead: "Ce lien ne marche pas.",
              soft: "Il a dû être modifié en route.",
              body: "Le secret est toujours là, mais ce lien ne suffit pas à l'ouvrir. Demandez à la personne qui vous l'a envoyé de vous renvoyer le lien d'origine, tel quel.",
            };
        }
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "Ce lien a déjà servi",
            soft: "et ne marche plus.",
            // Le plus souvent, on rouvre un lien qu'on a déjà lu : c'est dit d'abord.
            body: "Si vous l'avez déjà ouvert, c'est normal, car il ne s'ouvre qu'une fois. Si vous avez encore besoin du secret, demandez un nouveau lien à la personne qui vous l'a envoyé. Si ce n'était pas vous, prévenez-\u2060la, car quelqu'un d'autre a peut-\u2060être lu le secret.",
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
            body: `Soit quelqu'un a essayé ${limits.openAttempts}\u00a0fois de l'ouvrir sans y arriver, par exemple avec une mauvaise phrase de passe, soit ce lien nous a été signalé. Si vous connaissez la personne qui vous l'a envoyé, demandez-\u2060lui un nouveau lien. Si ces essais ne venaient pas de vous, dites-\u2060le-\u2060lui aussi, car quelqu'un d'autre a peut-\u2060être eu le lien.`,
          };
        case "withdrawn":
          return {
            lead: "Ce secret a été effacé",
            soft: "avant que vous l'ouvriez.",
            body: "La personne qui vous l'a envoyé l'a effacé. Il n'avait jamais été ouvert. Si vous l'attendiez, demandez-\u2060lui un nouveau lien.",
          };
        case "unreceived":
          return {
            lead: "Le secret a été effacé",
            soft: "avant d'arriver.",
            body: "Vous l'avez ouvert, mais il n'a pas été reçu et enregistré à temps. Personne d'autre ne l'a lu. Demandez un nouveau lien à la personne qui vous l'a envoyé. Si votre connexion est lente, utilisez-\u2060en une meilleure pour ouvrir ce nouveau lien.",
          };
        case "unknown":
          return {
            lead: "Ce lien ne mène à rien.",
            soft: "Le secret est introuvable.",
            body: "Le lien est peut-\u2060être incomplet, ou trop ancien. Vérifiez-\u2060le, ou demandez-\u2060en un nouveau à la personne qui vous l'a envoyé.",
          };
      }
    },
    /** La même chose, quand c'était la réponse à sa propre demande : il n'y a pas de lien à redemander, mais une demande à refaire. */
    answerEnd(phase: EndPhase): EndCopy {
      const again = "Créez une nouvelle demande, et demandez à la personne de répondre encore une fois.";
      if (phase.name !== "gone") {
        return { lead: "La réponse est illisible.", soft: "Elle a pu être modifiée.", body: `Votre appareil n'a pas réussi à l'ouvrir. ${again}` };
      }
      switch (phase.reason) {
        case "opened":
          return {
            lead: "Réponse déjà ouverte.",
            soft: "Elle ne s'ouvre qu'une fois.",
            body: "Si vous l'avez déjà ouverte, c'est normal. S'il vous la faut encore, créez une nouvelle demande. Si ce n'était pas vous, prévenez la personne qui a répondu, car quelqu'un d'autre a peut-\u2060être lu le secret.",
          };
        case "expired":
          return { lead: "La réponse a expiré", soft: "sans avoir été ouverte.", body: `Elle a été effacée à la date prévue. ${again}` };
        case "attempts":
          return {
            lead: "La réponse a été effacée",
            soft: "sans avoir été lue.",
            body: `Soit elle nous a été signalée, soit quelqu'un a essayé ${limits.openAttempts}\u00a0fois de l'ouvrir sans le bon lien. ${again}`,
          };
        case "withdrawn":
          return {
            lead: "La réponse a été effacée",
            soft: "avant que vous l'ouvriez.",
            body: "La personne qui a répondu l'a effacée. Cette réponse n'avait jamais été ouverte. Si vous en avez toujours besoin, créez une nouvelle demande.",
          };
        case "unreceived":
          return {
            lead: "La réponse a été effacée",
            soft: "avant d'arriver.",
            body: `Vous l'avez ouverte, mais elle n'a pas été reçue et enregistrée à temps. Personne d'autre ne l'a lue. ${again} Si votre connexion est lente, utilisez-\u2060en une meilleure la prochaine fois.`,
          };
        case "unknown":
          // Une réponse expirée le dit. Ici, le lien reçu ne désigne rien : quelqu'un a sans doute répondu n'importe quoi.
          return { lead: "La réponse est introuvable.", soft: "Elle ne mène à aucun secret.", body: again };
      }
    },
  };
}

export type OpenMessages = ReturnType<typeof openFr>;
