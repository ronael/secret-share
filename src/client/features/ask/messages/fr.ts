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
        return "Trop de demandes d'un coup depuis cette connexion. Réessayez dans une minute.";
      case "blocked":
        return "Le service a refusé cette demande. Réessayez dans un moment, ou depuis une autre connexion.";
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
        answer: { title: "Votre client répond sur la page", text: "Il écrit un mot de passe ou dépose des fichiers, sans créer de compte. Son appareil les chiffre avant l'envoi." },
        open: { title: "Vous ouvrez la réponse, une seule fois", text: "Elle est ensuite effacée. Personne d'autre que vous ne peut la lire, même pas nous." },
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
          return "Le service a refusé cette demande. Réessayez dans un moment, ou depuis une autre connexion.";
        case "rate-limited":
          return `Trop de créations d'un coup depuis cette connexion\u00a0: au plus ${limits.creationsPerMinute} par minute. Réessayez dans une minute.`;
        case "throttled":
          return "Trop de demandes d'un coup depuis cette connexion. Réessayez dans une minute.";
        case "daily-limit":
          return `Le service a été trop demandé aujourd'hui. Réessayez ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "line-limit":
          return `Trop de créations aujourd'hui depuis cette connexion. Réessayez ${f.deadline(nextUtcDay(Date.now()))}, ou depuis une autre.`;
        case "quota":
          return `Le service a atteint sa limite de requêtes du jour. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "network":
          return "La demande n'a pas pu être créée. Vérifiez votre connexion, puis réessayez.";
        case "server":
          return "Le serveur n'a pas pu créer la demande. Réessayez dans un instant.";
      }
    },
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    ready: { lead: "La demande est prête.", soft: "À vous de l'envoyer." },
    waiting: { lead: "Pas encore de réponse.", soft: "Elle arrivera ici." },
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
    copyRefused: "Votre navigateur a refusé la copie. Le lien est sélectionné\u00a0: copiez-\u2060le à la main.",
    /** Les moyens de rouvrir la demande, une fois cette page fermée. */
    ways: {
      title: "Pour retrouver la réponse",
      needed: "Choisissez un moyen avant de fermer cette page. Sans lui, personne ne pourra lire la réponse.",
      ready: "C'est prêt\u00a0: vous pouvez fermer cette page.",
      passkey: {
        title: "Passkey",
        text: "Rouvrez le lien envoyé\u00a0: votre visage ou votre empreinte suffit.",
        action: "Ajouter",
        busy: "En attente…",
        done: "Ajoutée",
        doneAnnouncement: "Passkey ajoutée.",
        /** Le nom sous lequel le gestionnaire de mots de passe la montre. */
        name: (day: string) => `Mes demandes, ${day}`,
      },
      passphrase: {
        title: "Phrase de passe",
        text: "Rouvrez le lien envoyé, puis tapez-\u2060la.",
        action: "Choisir",
        change: "Changer",
        /** À la place de `text`, quand quelqu'un qui a le lien envoyé s'est trompé trop de fois. */
        spent: "Désactivée après trop d'essais faux. Choisissez-\u2060en une autre.",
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
        hint: `Au moins ${crypto.passphraseAdvisedLength}\u00a0caractères. Personne d'autre ne la connaîtra\u00a0: le service ne peut pas vous la rendre.`,
        suggested: "Copiez-\u2060la maintenant\u00a0: elle ne s'affichera plus.",
        copyRefused: "Votre navigateur a refusé la copie. La phrase est sélectionnée\u00a0: copiez-\u2060la à la main.",
        save: "Enregistrer",
        saving: "Enregistrement…",
      },
      link: {
        title: "Lien privé",
        text: "Il ouvre la réponse à lui seul\u00a0: gardez-\u2060le pour vous.",
        copy: "Copier",
        copied: "Copié",
        copiedAnnouncement: "Lien privé copié.",
        copyRefused: "Votre navigateur a refusé la copie. Le lien est sélectionné ci-dessous\u00a0: copiez-\u2060le à la main.",
      },
      problem(problem: SpareProblem): string {
        switch (problem) {
          case "cancelled":
            return "Aucune passkey n'a été ajoutée. Réessayez, ou choisissez un autre moyen.";
          case "unsupported":
            return "Cet appareil ne le permet pas. Choisissez un autre moyen.";
          case "too-short":
            return `Trop courte, elle se devinerait\u00a0: il en faut au moins ${crypto.passphraseAdvisedLength}\u00a0caractères.`;
          default:
            return watched(problem);
        }
      },
    },
    /** Le titre de l'onglet, quand elle arrive alors qu'on est ailleurs. */
    arrived: "La réponse est arrivée.",
    expires: "Expire",
    answers: "Réponse",
    /** À côté de « Réponse » : la première qui arrive ferme la demande, d'où qu'elle vienne. */
    onlyOne: "Une seule, de toute personne qui a ce lien",
    checked: (when: string) => `Vérifié ${when}.`,
    /** Après une vérification qui n'a pas abouti : ce qui est affiché date de la précédente. */
    lastChecked: (when: string) => `Dernière vérification\u00a0: ${when}.`,
    again: "Vérifier de nouveau",
    /** La réponse à « Vérifier de nouveau », quand rien n'a changé. */
    still: "Toujours rien",
    /** Le serveur n'a jamais répondu : on ne sait rien de la demande. */
    unreachable: { lead: "Impossible de vérifier.", soft: "Pour le moment.", retry: "Réessayer" },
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
            soft: "Il a mal été copié.",
            body: "Copiez à nouveau votre lien privé en entier, jusqu'au dernier caractère, puis ouvrez-\u2060le.",
          };
        case "exposed":
          return {
            lead: "Ce lien n'est plus sûr.",
            soft: "Une appli l'a modifié.",
            body: "En le récrivant, elle a envoyé sa clé au serveur avec l'adresse. Par prudence, créez une nouvelle demande, envoyez son lien à la place du premier, et dites à la personne de ne plus répondre à celui-là.",
          };
        case "unreadable":
          return {
            lead: "La réponse est illisible.",
            soft: "Elle a pu être modifiée.",
            body: "Elle ne se déchiffre pas avec votre lien privé. Créez une nouvelle demande, et prévenez la personne\u00a0: elle devra répondre de nouveau.",
          };
        case "gone":
          break;
      }
      switch (phase.reason) {
        case "cancelled":
          return {
            lead: "Demande annulée.",
            soft: "Personne n'y répondra.",
            body: "Le lien que vous avez envoyé ne sert plus à rien. Si quelqu'un l'ouvre, la page lui dit que la demande a été annulée.",
          };
        case "expired":
          return {
            lead: "La demande a expiré.",
            soft: "Le délai est passé.",
            body: `Une demande attend ${life}, puis sa réponse vous attend aussi ${life}. Si vous avez toujours besoin de ce secret, créez une nouvelle demande.`,
          };
        case "unknown":
          return {
            lead: "Plus aucune trace.",
            soft: "Trop de temps a passé.",
            body: `Le service oublie une demande ${f.duration(limits.tombstoneSeconds)} après sa fin. Celle-ci a expiré ou a été annulée il y a plus longtemps.`,
          };
      }
    },
  };
}

export type AskMessages = ReturnType<typeof askFr>;
