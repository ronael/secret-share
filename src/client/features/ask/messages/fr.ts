import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { CreationProblem } from "../../../core/creation-problem";
import type { WatchProblem } from "../../../core/watch";
import type { Format } from "../../../i18n/format";
import type { AskEnd, SpareProblem } from "../store";

/**
 * Les textes de la personne qui demande un secret, en français : la référence des autres
 * langues. Chaque titre tient en deux lignes sur un ordinateur : l'écran ne saute pas.
 */
export function askFr(f: Format) {
  const { limits, crypto } = projectConfig;
  const life = f.duration(limits.requestSeconds);
  const watched = (problem: WatchProblem): string => {
    switch (problem) {
      case "network":
        return "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.";
      case "server":
        return "Le service a un problème. Réessayez dans un moment.";
      case "throttled":
        return "Ce site a reçu trop de visites depuis votre connexion internet en peu de temps. Attendez une minute, puis réessayez.";
      case "blocked":
        return "Ce site bloque en ce moment les visites depuis votre connexion internet, pour se protéger des abus. Réessayez plus tard, ou depuis une autre connexion.";
      case "quota":
        return `Le service a reçu trop de visites aujourd'hui. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
      case "refused":
        return "Le serveur ne reconnaît pas ce lien privé. Si vous attendez toujours une réponse, créez une nouvelle demande.";
    }
  };
  return {
    start: {
      lead: "Demandez un mot de passe",
      soft: "sans le recevoir par mail.",
      /** Ce qui va se passer, dans l'ordre. */
      steps: {
        send: { title: "Vous envoyez un lien", text: "À un client ou un collègue. Ce lien permet de répondre, pas de lire la réponse." },
        answer: { title: "La personne répond sur la page", text: "Elle écrit le mot de passe ou joint des fichiers, sans créer de compte. Son appareil chiffre tout avant l'envoi, et nous ne pouvons rien lire." },
        open: { title: "Vous revenez lire la réponse", text: "Nous ne pouvons pas vous prévenir, alors pensez à revenir. La page suivante vous dira comment. La réponse ne s'ouvre qu'une fois." },
      },
      note: `La demande reste ouverte ${life}.`,
      create: "Créer la demande",
      creating: "Création…",
    },
    creationProblem(problem: CreationProblem): string {
      switch (problem) {
        case "session-expired":
          return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
        case "blocked":
          return "Ce site bloque en ce moment les visites depuis votre connexion internet, pour se protéger des abus. Réessayez plus tard, ou depuis une autre connexion.";
        case "rate-limited":
          return `On ne peut pas créer plus de ${limits.creationsPerMinute} secrets ou demandes par minute depuis une même connexion internet. Attendez une minute, puis réessayez.`;
        case "throttled":
          return "Ce site a reçu trop de visites depuis votre connexion internet en peu de temps. Attendez une minute, puis réessayez.";
        case "daily-limit":
          return `La demande n'a pas pu être créée, car le service a atteint sa limite pour aujourd'hui. Vous pourrez réessayer ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "line-limit":
          return `Ce site limite ce que chaque connexion internet peut créer par jour, et la vôtre a atteint cette limite. Vous pourrez réessayer ${f.deadline(nextUtcDay(Date.now()))}, ou dès maintenant depuis une autre connexion.`;
        case "quota":
          return `Le service a reçu trop de visites aujourd'hui. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "La demande n'a pas pu être créée. Vérifiez votre connexion, puis réessayez.";
        case "server":
          return "Le serveur n'a pas pu créer la demande. Réessayez dans un instant.";
      }
    },
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    ready: { lead: "La demande est prête", soft: "à être envoyée." },
    waiting: { lead: "Pas encore de réponse.", soft: "Elle arrivera ici." },
    /** On est venu par un lien privé : le sien, gardé de côté, ou celui qu'un autre a donné pour lire la réponse aussi. */
    given: {
      title: "C'est vous qui avez fait cette demande\u00a0?",
      body: "Si quelqu'un d'autre vous a donné ce lien privé, ne vous en servez pas, car cette personne pourrait lire la réponse elle aussi. Créez plutôt votre propre demande.",
    },
    link: {
      label: "Lien à envoyer",
      qr: "QR code",
      qrLabel: "QR code du lien à envoyer",
      qrHint: "La personne peut le scanner avec son téléphone pour vous répondre. Ce code ne permet pas de lire la réponse.",
      copy: "Copier le lien",
      copied: "Copié",
      copiedAnnouncement: "Lien à envoyer copié.",
      share: "Partager",
    },
    copyRefused: "Votre navigateur a refusé la copie. Le lien est déjà sélectionné. Pour le copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
    /** Les moyens de rouvrir la demande, une fois cette page fermée. */
    ways: {
      title: "Pour retrouver la réponse",
      needed: "Avant de fermer cette page, choisissez comment y revenir. Sinon, vous risquez de ne jamais pouvoir lire la réponse.",
      ready: "C'est fait. Une fois le lien envoyé, vous pouvez fermer cette page.",
      passkey: {
        title: "Passkey",
        /** La question est celle que pose la page de ce lien (`own`, dans les textes de la réponse) : un test vérifie l'accord. */
        text: "Vous ouvrirez le lien que vous avez envoyé. Sous «\u00a0C'est vous qui avez fait cette demande\u00a0?\u00a0», votre appareil vous reconnaîtra (visage, empreinte ou code).",
        action: "Ajouter",
        busy: "En attente…",
        done: "Ajoutée",
        doneAnnouncement: "Passkey ajoutée.",
        /** Le nom sous lequel le gestionnaire de mots de passe la montre. */
        name: (day: string) => `Mes demandes, ${day}`,
      },
      passphrase: {
        title: "Phrase de passe",
        text: "Vous ouvrirez le lien que vous avez envoyé. Sous «\u00a0C'est vous qui avez fait cette demande\u00a0?\u00a0», vous taperez cette phrase.",
        action: "Choisir",
        change: "Changer",
        /**
         * À la place de `text`. Trop d'erreurs, ou trop d'essais en tout, justes compris : le serveur ne dit pas
         * lequel des deux, et la demande refuserait peut-être aussi une autre phrase.
         */
        spent: "Il y a eu trop d'essais, et votre phrase de passe ne marche plus. Copiez plutôt votre lien privé.",
        doneAnnouncement: "Phrase de passe enregistrée.",
        /** Le nom sous lequel le gestionnaire de mots de passe la retient : chaque demande a la sienne. */
        name: (expiry: string) => `Demande qui expire ${expiry}`,
        label: "Votre phrase de passe",
        /** Il partage le champ avec « Générer », jusque sur le plus petit téléphone : très court. */
        placeholder: "À choisir",
        reveal: "Afficher la phrase de passe",
        suggest: "Générer",
        suggestedAnnouncement: "Une phrase de passe est écrite dans le champ.",
        copy: "Copier",
        copied: "Copiée",
        copiedAnnouncement: "Phrase de passe copiée.",
        hint: `Mettez au moins ${crypto.passphraseAdvisedLength}\u00a0caractères. Ne l'oubliez pas, nous ne pourrons pas vous la redonner.`,
        suggested: "Copiez-\u2060la maintenant, elle ne s'affichera plus.",
        copyRefused: "Votre navigateur a refusé la copie. La phrase est déjà sélectionnée. Pour la copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
        save: "Enregistrer",
        saving: "Enregistrement…",
      },
      link: {
        title: "Lien privé",
        text: "Ce lien suffit pour ouvrir la réponse, alors gardez-\u2060le pour vous.",
        copy: "Copier",
        copied: "Copié",
        copiedAnnouncement: "Lien privé copié.",
        copyRefused: "Votre navigateur a refusé la copie. Le lien est affiché en dessous, déjà sélectionné. Pour le copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
      },
      problem(problem: SpareProblem): string {
        switch (problem) {
          case "cancelled":
            return "Aucune passkey n'a été ajoutée. Réessayez, ou choisissez un autre moyen.";
          case "unsupported":
            return "Ce navigateur ne permet pas d'utiliser une passkey ici. Choisissez un autre moyen.";
          case "too-short":
            return `Elle est trop courte et se devinerait vite. Mettez au moins ${crypto.passphraseAdvisedLength}\u00a0caractères.`;
          case "used-up":
            // Dit d'une passkey comme d'une phrase, sans promettre qu'une autre serait acceptée.
            return "Nous ne pouvons pas l'ajouter à cette demande. Copiez plutôt votre lien privé.";
          default:
            return watched(problem);
        }
      },
    },
    /** Le titre de l'onglet, une fois la réponse là. */
    arrived: "La réponse est arrivée.",
    expires: "Expire",
    answers: "Réponse",
    /** À côté de « Réponse » : la première qui arrive ferme la demande, d'où qu'elle vienne. */
    onlyOne: "Seule la première est gardée",
    checked: (when: string) => `Vérifié ${when}.`,
    /** Après une vérification qui n'a pas abouti : ce qui est affiché date de la précédente. */
    lastChecked: (when: string) => `Dernière vérification\u00a0: ${when}.`,
    again: "Vérifier de nouveau",
    /** La réponse à « Vérifier de nouveau », quand rien n'a changé. */
    still: "Toujours rien",
    /** Le serveur n'a jamais répondu : on ne sait rien de la demande. */
    unreachable: { lead: "Impossible de vérifier", soft: "pour le moment.", retry: "Réessayer" },
    problem: watched,
    cancel: {
      title: "Envoyée à la mauvaise personne\u00a0?",
      body: "Tant que personne n'a répondu, vous pouvez annuler la demande.",
      action: "Annuler la demande",
      confirmTitle: "L'annuler pour de bon\u00a0?",
      confirmBody: "Plus personne ne pourra vous répondre avec le lien que vous avez envoyé.",
      confirm: "Oui, l'annuler",
      keep: "La garder",
      busy: "Annulation…",
    },
    another: "Créer une nouvelle demande",
    /** Pourquoi il n'y a plus de réponse à attendre, et ce que la personne peut faire. */
    end(phase: AskEnd): { lead: string; soft: string; body: string } {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "Ce lien est abîmé.",
            soft: "Il a dû être mal copié.",
            body: "Copiez à nouveau votre lien privé en entier, jusqu'au dernier caractère, puis ouvrez-\u2060le.",
          };
        case "exposed":
          return {
            lead: "Ce lien n'est plus sûr.",
            soft: "Il a été modifié en route.",
            body: "Une messagerie ou une autre application l'a modifié. À cause de cela, nous avons reçu la clé qui permet de lire la réponse, alors que nous ne devrions jamais l'avoir. Par prudence, créez une nouvelle demande et envoyez le nouveau lien à la personne. Dites-\u2060lui de ne plus répondre au premier. Si elle y a déjà répondu, demandez-\u2060lui d'effacer sa réponse avec son lien de suivi et, si c'était un mot de passe, de le changer.",
          };
        case "unreadable":
          return {
            // Ce sont parfois les clés gardées avec la demande : rien ne dit alors que quelqu'un y a répondu.
            lead: "Cette demande est illisible.",
            soft: "Elle a pu être modifiée.",
            body: "Votre lien privé ne permet pas de déchiffrer ce que nous avons gardé. Créez une nouvelle demande, et envoyez-\u2060la à la personne. Si elle avait déjà répondu, elle devra le refaire.",
          };
        case "gone":
          break;
      }
      switch (phase.reason) {
        case "cancelled":
          return {
            lead: "Demande annulée.",
            soft: "On ne peut plus y répondre.",
            body: "Si quelqu'un ouvre votre lien, la page lui dit que la demande a été annulée. Si ce n'est pas vous qui l'avez annulée, quelqu'un qui a votre lien privé l'a fait, ou nous l'avons effacée parce qu'elle nous a été signalée.",
          };
        case "expired":
          return {
            lead: "La demande a expiré",
            soft: "et ne marche plus.",
            body: `Une demande reste ouverte ${life}, et la réponse est gardée ${life} après son arrivée. Si vous avez toujours besoin d'une réponse, créez une nouvelle demande.`,
          };
        case "unknown":
          return {
            lead: "Il ne reste aucune trace",
            soft: "de cette demande.",
            body: `Elle a expiré ou a été annulée il y a plus de ${f.duration(limits.tombstoneSeconds)}. Au-\u2060delà, nous n'en gardons aucune trace.`,
          };
      }
    },
  };
}

export type AskMessages = ReturnType<typeof askFr>;
