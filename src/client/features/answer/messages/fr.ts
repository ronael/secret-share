import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { WatchProblem } from "../../../core/watch";
import type { Format } from "../../../i18n/format";
import type { AnswerEnd, ClaimProblem } from "../store";

/**
 * Les textes de la personne à qui l'on demande un secret, en français : la référence des autres
 * langues. Elle ne connaît sans doute pas le service, et quelqu'un se fait peut-être passer pour
 * un autre : la page le lui dit avant tout, et n'affiche aucun texte écrit par qui demande.
 */
export function answerFr(f: Format) {
  const { limits, name } = projectConfig;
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
        return "Le serveur ne reconnaît pas ce lien.";
    }
  };
  const spent =
    "Trop d'essais\u00a0: votre phrase de passe n'ouvre plus rien. Il reste votre lien privé, ou votre passkey si vous en avez ajouté une. Sans l'un ni l'autre, créez une nouvelle demande.";
  return {
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    /** Une seule phrase, coupée en deux lignes : la question « qui demande ? » vient juste en dessous. */
    writing: { title: "On vous demande un secret", lead: "On vous demande", soft: "un secret." },
    caution: {
      title: "Connaissez-vous la personne qui vous a envoyé ce lien\u00a0?",
      // « que vous aviez déjà » : le numéro écrit dans le message est peut-être celui d'un escroc.
      body: "Nous ne savons pas qui elle est. Au moindre doute, appelez-\u2060la, à un numéro que vous aviez déjà. Aucune banque, aucune administration, aucun livreur ne demande un mot de passe de cette façon\u00a0; et un code reçu par SMS ne se donne à personne.",
    },
    /** Le serveur n'a jamais répondu : on ne sait rien de la demande. */
    unreachable: { lead: "Impossible de vérifier.", soft: "Pour le moment.", retry: "Réessayer" },
    problem: watched,
    /** La réponse est peut-être arrivée quand même : seule la confirmation s'est perdue. */
    undelivered: {
      lead: "Envoi non confirmé.",
      soft: "Vous pouvez réessayer.",
      /** Dans le pli, au-dessus du cachet. */
      label: "Secret chiffré, prêt à repartir",
      retry: "Réessayer",
      retrying: "Envoi…",
      problem(problem: WatchProblem): string {
        switch (problem) {
          case "network":
            return "La connexion ou le serveur a lâché. Réessayez sans fermer cette page\u00a0: votre secret est prêt.";
          case "server":
            return "Le service a un problème. Réessayez dans un moment, sans fermer cette page\u00a0: votre secret est prêt.";
          case "throttled":
            return "Trop de demandes d'un coup depuis cette connexion. Réessayez dans une minute, sans fermer cette page.";
          case "blocked":
            return "Le service a refusé cet envoi. Réessayez dans un moment, sans fermer cette page.";
          case "quota":
            return `Le service a atteint sa limite du jour. Gardez cette page ouverte, et réessayez ${f.deadline(nextUtcDay(Date.now()))}.`;
          case "refused":
            return "Le serveur ne reconnaît pas ce lien. Demandez-en un nouveau à la personne qui vous l'a envoyé.";
        }
      },
    },
    /** La personne qui a fait la demande rouvre le lien qu'elle a envoyé : elle peut la retrouver. */
    own: {
      /** Tant que personne n'a répondu : la page sert d'abord à qui l'on demande. */
      waiting: {
        question: "C'est vous qui demandez\u00a0?",
        body: "Personne n'a encore répondu. Retrouvez votre demande avec ce que vous aviez choisi en la créant.",
      },
      answered: {
        question: "C'est vous qui l'avez demandé\u00a0?",
        body: "Retrouvez la réponse avec ce que vous aviez choisi en créant la demande.",
      },
      /** À la place de `body` : quelqu'un qui a ce lien s'est trompé de phrase trop de fois. */
      spent,
      /** De même : l'appli où l'on a rouvert ce lien l'affiche dans son propre navigateur, qui ne connaît pas les passkeys. */
      elsewhere: "Ce navigateur ne sait pas se servir de votre passkey. Ouvrez ce lien dans un autre, comme Safari ou Chrome.",
      passkey: "Avec ma passkey",
      busy: "En attente…",
      passphrase: "Votre phrase de passe",
      reveal: "Afficher la phrase de passe",
      open: "Ouvrir",
      opening: "Ouverture…",
      problem(problem: ClaimProblem): string {
        switch (problem.name) {
          case "cancelled":
            return "Rien n'a été ouvert. Réessayez quand vous voulez.";
          case "unsupported":
            return "Cet appareil ne le permet pas. Essayez depuis un autre, ou avec votre lien privé.";
          case "other-passkey":
            return "Cette passkey n'est pas celle de cette demande. Essayez avec une autre.";
          case "wrong-passphrase":
            if (problem.attemptsLeft === 0) return spent;
            return `Cette phrase de passe ne convient pas. Encore ${problem.attemptsLeft}\u00a0${problem.attemptsLeft > 1 ? "essais" : "essai"}, puis la vôtre n'ouvrira plus rien.`;
          default:
            return watched(problem.name);
        }
      },
    },
    discover: `Découvrir ${name.display}`,
    /** Pourquoi on ne peut pas répondre, et ce que la personne peut faire. */
    end(phase: AnswerEnd): { lead: string; soft: string; body: string } {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "Ce lien est abîmé.",
            soft: "Il a mal été copié.",
            body: "Copiez à nouveau le lien en entier, jusqu'au dernier caractère, depuis le message d'origine, puis ouvrez-\u2060le.",
          };
        case "unsafe":
          return {
            lead: "Ce lien n'est pas sûr.",
            soft: "Rien n'a été envoyé.",
            body: "Le serveur présente une autre clé que celle du lien\u00a0: quelqu'un d'autre aurait pu lire votre réponse. Prévenez la personne qui vous a envoyé ce lien, et demandez-\u2060lui-en un nouveau.",
          };
        case "closed":
          break;
      }
      const lost = phase.lost ? "Votre secret n'est pas parti. " : "";
      switch (phase.reason) {
        case "answered":
          return {
            lead: "Quelqu'un a répondu.",
            soft: "Le lien a déjà servi.",
            body: `${lost}Si cette réponse n'est pas de vous, prévenez la personne qui vous a envoyé ce lien\u00a0: elle a peut-être reçu un faux secret. Demandez-\u2060lui un nouveau lien.`,
          };
        case "cancelled":
          return {
            lead: "Demande annulée.",
            soft: "Vous n'avez rien à faire.",
            // Un lien signalé s'annule aussi : il ne faut pas renvoyer vers un escroc qui l'aurait envoyé.
            body: `${lost}La personne qui vous a envoyé ce lien l'a annulée, ou nous l'avons effacée après un signalement. Si vous ne connaissez pas cette personne, ne répondez à aucun autre lien de sa part.`,
          };
        case "expired":
          return {
            lead: "La demande a expiré.",
            soft: "Il est trop tard.",
            body: `${lost}Elle est restée ouverte ${life}. Si la personne qui vous a envoyé ce lien attend toujours ce secret, demandez-\u2060lui un nouveau lien.`,
          };
        case "unknown":
          return {
            lead: "Ce lien ne mène à rien.",
            soft: "Il a pu être mal copié.",
            body: `${lost}Aucune demande ne correspond à cette adresse. Le lien est peut-être incomplet, ou trop ancien\u00a0: vérifiez-\u2060le, ou demandez-en un nouveau.`,
          };
      }
    },
  };
}

export type AnswerMessages = ReturnType<typeof answerFr>;
