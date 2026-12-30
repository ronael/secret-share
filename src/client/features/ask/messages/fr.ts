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
        return "Il y a trop de trafic depuis votre connexion. Réessayez dans une minute.";
      case "blocked":
        return "Le service a bloqué votre connexion. Réessayez dans un moment, ou depuis une autre.";
      case "quota":
        return `Le service a atteint sa limite du jour. Revenez ${f.deadline(nextUtcDay(Date.now()))}.`;
      case "refused":
        return "Le serveur ne reconnaît pas ce lien privé.";
    }
  };
  return {
    start: {
      lead: "Demandez un mot de passe",
      soft: "sans le recevoir par mail.",
      /** Ce qui va se passer, dans l'ordre. */
      steps: {
        send: { title: "Vous envoyez un lien", text: "À un client ou à un collègue. Ce lien permet de vous répondre, pas de lire la réponse." },
        answer: { title: "Votre client répond sur la page", text: "Il écrit le mot de passe ou joint des fichiers, sans créer de compte. Son appareil chiffre tout avant l'envoi, et nous ne pouvons rien lire." },
        open: { title: "Vous revenez lire la réponse", text: "Nous ne vous prévenons pas par mail, pensez à revenir. La réponse se lit une seule fois, puis elle est effacée." },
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
          return "Le service a bloqué votre connexion. Réessayez dans un moment, ou depuis une autre.";
        case "rate-limited":
          return `On ne peut pas créer plus de ${limits.creationsPerMinute} secrets ou demandes par minute depuis une même connexion. Réessayez dans une minute.`;
        case "throttled":
          return "Il y a trop de trafic depuis votre connexion. Réessayez dans une minute.";
        case "daily-limit":
          return `Le service a atteint sa limite du jour. Réessayez ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "line-limit":
          return `Trop de secrets ou de demandes créés aujourd'hui depuis cette connexion. Réessayez ${f.deadline(nextUtcDay(Date.now()))}, ou depuis une autre.`;
        case "quota":
          return `Le service a atteint sa limite du jour. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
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
      body: "Ce lien privé permet de lire la réponse. Si quelqu'un vous l'a donné, cette personne pourra la lire aussi. Créez plutôt votre propre demande.",
    },
    link: {
      label: "Lien à envoyer",
      qr: "QR code",
      qrLabel: "QR code du lien à envoyer",
      qrHint: "Scannez-\u2060le avec l'appareil photo d'un téléphone. Il permet de vous répondre, pas de lire la réponse.",
      copy: "Copier le lien",
      copied: "Copié",
      copiedAnnouncement: "Lien à envoyer copié.",
      share: "Partager",
    },
    copyRefused: "Votre navigateur a refusé la copie. Le lien est sélectionné, copiez-\u2060le à la main.",
    /** Les moyens de rouvrir la demande, une fois cette page fermée. */
    ways: {
      title: "Pour retrouver la réponse",
      needed: "Avant de fermer cette page, choisissez comment y revenir. Sinon, personne ne pourra lire la réponse.",
      ready: "C'est fait, vous pouvez fermer cette page.",
      passkey: {
        title: "Passkey",
        text: "Rouvrez le lien que vous avez envoyé, puis utilisez votre visage ou votre empreinte.",
        action: "Ajouter",
        busy: "En attente…",
        done: "Ajoutée",
        doneAnnouncement: "Passkey ajoutée.",
        /** Le nom sous lequel le gestionnaire de mots de passe la montre. */
        name: (day: string) => `Mes demandes, ${day}`,
      },
      passphrase: {
        title: "Phrase de passe",
        text: "Rouvrez le lien que vous avez envoyé, puis tapez-\u2060la.",
        action: "Choisir",
        change: "Changer",
        /**
         * À la place de `text`. Trop d'erreurs, ou trop d'essais en tout, justes compris : le serveur ne dit pas
         * lequel des deux, et la demande refuserait peut-être aussi une autre phrase.
         */
        spent: "Votre phrase de passe ne marche plus. Copiez plutôt votre lien privé.",
        doneAnnouncement: "Phrase de passe enregistrée.",
        /** Le nom sous lequel le gestionnaire de mots de passe la retient : chaque demande a la sienne. */
        name: (expiry: string) => `Demande qui expire ${expiry}`,
        label: "Votre phrase de passe",
        /** Il partage le champ avec « Proposer », jusque sur le plus petit téléphone : très court. */
        placeholder: "À choisir",
        reveal: "Afficher la phrase de passe",
        suggest: "Proposer",
        suggestedAnnouncement: "Phrase de passe proposée, visible dans le champ.",
        copy: "Copier",
        copied: "Copiée",
        copiedAnnouncement: "Phrase de passe copiée.",
        hint: `Mettez au moins ${crypto.passphraseAdvisedLength}\u00a0caractères. Ne l'oubliez pas, nous ne pourrons pas vous la redonner.`,
        suggested: "Copiez-\u2060la maintenant, elle ne s'affichera plus.",
        copyRefused: "Votre navigateur a refusé la copie. La phrase est sélectionnée, copiez-\u2060la à la main.",
        save: "Enregistrer",
        saving: "Enregistrement…",
      },
      link: {
        title: "Lien privé",
        text: "Il suffit pour ouvrir la réponse, alors gardez-\u2060le pour vous.",
        copy: "Copier",
        copied: "Copié",
        copiedAnnouncement: "Lien privé copié.",
        copyRefused: "Votre navigateur a refusé la copie. Le lien est sélectionné ci-\u2060dessous, copiez-\u2060le à la main.",
      },
      problem(problem: SpareProblem): string {
        switch (problem) {
          case "cancelled":
            return "Aucune passkey n'a été ajoutée. Réessayez, ou choisissez un autre moyen.";
          case "unsupported":
            return "Cet appareil ne le permet pas. Choisissez un autre moyen.";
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
      confirmBody: "Le lien que vous avez envoyé ne permettra plus de vous répondre.",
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
            soft: "Une appli l'a modifié.",
            body: "En le modifiant, elle nous a envoyé la clé qu'il contient. Par prudence, créez une nouvelle demande et envoyez le nouveau lien à la personne. Dites-\u2060lui de ne plus répondre au premier. Si elle y a déjà répondu, demandez-\u2060lui d'effacer sa réponse avec son lien de suivi.",
          };
        case "unreadable":
          return {
            lead: "La réponse est illisible.",
            soft: "Elle a pu être modifiée.",
            body: "Votre lien privé ne permet pas de la déchiffrer. Créez une nouvelle demande, et demandez à la personne de répondre encore une fois.",
          };
        case "gone":
          break;
      }
      switch (phase.reason) {
        case "cancelled":
          return {
            lead: "Demande annulée.",
            soft: "Personne n'y répondra.",
            body: "Si quelqu'un ouvre votre lien, la page lui dit que la demande a été annulée. Si ce n'est pas par vous, c'est par nous, après un signalement.",
          };
        case "expired":
          return {
            lead: "La demande a expiré",
            soft: "et ne marche plus.",
            body: `Une demande reste ouverte ${life}, et la réponse est gardée ${life} après son arrivée. Si vous avez toujours besoin de ce secret, créez une nouvelle demande.`,
          };
        case "unknown":
          return {
            lead: "Il ne reste aucune trace",
            soft: "de cette demande.",
            body: `Nous gardons la trace d'une demande pendant ${f.duration(limits.tombstoneSeconds)} après sa fin. Celle-\u2060ci a expiré ou a été annulée il y a plus longtemps.`,
          };
      }
    },
  };
}

export type AskMessages = ReturnType<typeof askFr>;
