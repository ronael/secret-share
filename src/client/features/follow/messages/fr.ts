import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { SecretInfo } from "../../../../shared/secret-state";
import type { Format } from "../../../i18n/format";
import type { WatchProblem } from "../../../core/watch";
import type { FollowEnd } from "../store";

/**
 * Les textes du suivi d'un secret par la personne qui l'a envoyé, en français : la référence
 * des autres langues. On y dit « ouvert », et non « lu » : c'est tout ce que sait le serveur.
 * Ils valent aussi pour qui a répondu à une demande : il a envoyé un secret, mais jamais de lien.
 * Chaque titre tient en deux lignes sur un ordinateur : l'écran ne saute pas.
 */
export function followFr(f: Format) {
  const { limits } = projectConfig;
  return {
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    /** Le premier titre de qui vient de répondre à une demande : son geste est fini. */
    sent: { lead: "C'est envoyé.", soft: "Vous n'avez plus rien à faire." },
    waiting: {
      lead: "Pas encore ouvert.",
      soft: "Le secret attend toujours.",
      label(info: SecretInfo): string {
        if (info.kind === "text") return "Texte chiffré";
        // Comme sur la page qui l'ouvre : sous 1 Mo, la taille n'apprend rien.
        return info.approxBytes < 1_000_000 ? "Fichier chiffré" : `Fichier chiffré, environ ${f.size(info.approxBytes)}`;
      },
      expires: (deadline: string) => `Expire ${deadline}`,
      checked: (when: string) => `Vérifié ${when}.`,
      /** Après une vérification qui n'a pas abouti : ce qui est affiché date de la précédente. */
      lastChecked: (when: string) => `Dernière vérification\u00a0: ${when}.`,
      again: "Vérifier de nouveau",
      /** La réponse à « Vérifier de nouveau », quand rien n'a changé. */
      still: "Toujours pas ouvert",
    },
    /** Le serveur n'a jamais répondu : on ne sait rien du secret. */
    unreachable: { lead: "Impossible de vérifier", soft: "pour le moment.", retry: "Réessayer" },
    problem(problem: WatchProblem): string {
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
          // Un lien mal copié se voit avant : celui-ci est entier, et le copier de nouveau n'y changerait rien.
          return "Le serveur ne reconnaît pas ce lien de suivi. Rien n'a été effacé.";
      }
    },
    keepLink: {
      title: "Pour revenir ici",
      body: "Pour savoir plus tard si le secret a été ouvert, ou pour l'effacer, gardez ce lien de suivi. Ne le donnez à personne.",
      copy: "Copier le lien de suivi",
      copied: "Copié",
      copiedAnnouncement: "Lien de suivi copié.",
      copyRefused: "Votre navigateur a refusé la copie. Le lien est affiché en dessous, déjà sélectionné. Pour le copier, gardez le doigt dessus, ou faites Ctrl\u00a0+\u00a0C (Commande\u00a0+\u00a0C sur un Mac).",
    },
    withdraw: {
      title: "Envoyé à la mauvaise personne\u00a0?",
      body: "Tant que personne n'a ouvert le secret, vous pouvez l'effacer.",
      action: "Effacer le secret",
      confirmTitle: "L'effacer pour de bon\u00a0?",
      confirmBody: "Plus personne ne pourra ouvrir ce secret.",
      confirm: "Oui, l'effacer",
      keep: "Le garder",
      busy: "Effacement…",
    },
    another: "Envoyer un autre secret",
    /** Ce qu'est devenu le secret, et ce que la personne peut faire. */
    end(phase: FollowEnd): { lead: string; soft: string; body: string } {
      if (phase.name === "damaged") {
        return {
          lead: "Ce lien est abîmé.",
          soft: "Il a dû être mal copié.",
          body: "Copiez à nouveau votre lien de suivi en entier, jusqu'au dernier caractère, puis ouvrez-\u2060le.",
        };
      }
      switch (phase.reason) {
        case "opened":
        // Le serveur ne le dit qu'à la page qui a ouvert le secret : le suivi ne le reçoit jamais.
        case "unreceived":
          return {
            lead: "Le secret a été ouvert.",
            soft: "Il ne s'ouvre qu'une fois.",
            body: "Nous ne savons pas qui l'a ouvert. Demandez à la personne à qui vous l'avez envoyé si c'était bien elle. Si ce n'est pas elle, changez tout de suite le mot de passe ou le code que vous aviez envoyé.",
          };
        case "expired":
          return {
            lead: "Le secret a expiré",
            soft: "sans avoir été ouvert.",
            body: "Il a été effacé à la date prévue. Si la personne à qui vous l'avez envoyé en a encore besoin, créez un nouveau lien.",
          };
        case "attempts":
          return {
            lead: "Le secret a été effacé",
            soft: "sans avoir été lu.",
            body: `Soit quelqu'un a essayé ${limits.openAttempts}\u00a0fois de l'ouvrir sans y arriver, par exemple avec une mauvaise phrase de passe, soit le lien nous a été signalé. Demandez à la personne à qui vous l'avez envoyé si ces essais venaient d'elle. Sinon, quelqu'un d'autre a peut-\u2060être eu le lien.`,
          };
        case "withdrawn":
          return {
            // Pas « est effacé » : si le stockage ne répond pas, le contenu part un peu plus tard. L'accès, lui, est fermé.
            lead: "Ce secret ne s'ouvrira plus.",
            soft: "Personne ne l'avait ouvert.",
            body: "Nous l'effaçons de nos serveurs. Si quelqu'un essaie de l'ouvrir, la page lui dira que vous l'avez effacé.",
          };
        case "unknown":
          return {
            lead: "Il ne reste aucune trace",
            soft: "de ce secret.",
            body: `Il a été ouvert, a expiré ou a été effacé il y a plus de ${f.duration(limits.tombstoneSeconds)}. Au-\u2060delà, nous n'en gardons aucune trace.`,
          };
      }
    },
  };
}

export type FollowMessages = ReturnType<typeof followFr>;
