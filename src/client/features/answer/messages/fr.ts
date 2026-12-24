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
        return "Il y a trop de trafic depuis votre connexion. Réessayez dans une minute.";
      case "blocked":
        return "Le service a bloqué votre connexion. Réessayez dans un moment, ou depuis une autre.";
      case "quota":
        return `Le service a atteint sa limite du jour. Revenez ${f.deadline(nextUtcDay(Date.now()))}.`;
      case "refused":
        return "Le serveur ne reconnaît pas ce lien.";
    }
  };
  const spent =
    "Il y a eu trop d'essais, et votre phrase de passe ne marche plus. Il vous reste votre lien privé, ou votre passkey si vous en avez ajouté une. Sans l'un ni l'autre, créez une nouvelle demande.";
  return {
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    /** Une seule phrase, coupée en deux lignes : la question « qui demande ? » vient juste en dessous. */
    writing: { title: "On vous demande un secret", lead: "On vous demande", soft: "un secret." },
    caution: {
      title: "Connaissez-vous la personne qui vous a envoyé ce lien\u00a0?",
      // « que vous aviez déjà » : le numéro écrit dans le message est peut-être celui d'un escroc.
      body: "Nous ne savons pas qui elle est. Si vous avez un doute, appelez-\u2060la au numéro que vous aviez déjà. Une banque, les impôts ou un livreur ne vous demanderont jamais un mot de passe de cette façon. Et ne donnez jamais à personne un code reçu par SMS.",
    },
    /** Le serveur n'a jamais répondu : on ne sait rien de la demande. */
    unreachable: { lead: "Impossible de vérifier", soft: "pour le moment.", retry: "Réessayer" },
    problem: watched,
    /** La réponse est peut-être arrivée quand même : seule la confirmation s'est perdue. */
    undelivered: {
      lead: "L'envoi a pu échouer.",
      soft: "Vous pouvez réessayer.",
      /** Dans le pli, au-dessus du cachet. */
      label: "Secret chiffré, prêt à repartir",
      retry: "Réessayer",
      retrying: "Envoi…",
      problem(problem: WatchProblem): string {
        switch (problem) {
          case "network":
            return "La connexion ou le serveur a lâché. Réessayez sans fermer cette page, votre secret n'est pas perdu.";
          case "server":
            return "Le service a un problème. Réessayez dans un moment sans fermer cette page, votre secret n'est pas perdu.";
          case "throttled":
            return "Il y a trop de trafic depuis votre connexion. Réessayez dans une minute, sans fermer cette page.";
          case "blocked":
            return "Le service a refusé cet envoi. Réessayez dans un moment, sans fermer cette page.";
          case "quota":
            return `Le service a atteint sa limite du jour. Gardez cette page ouverte, et réessayez ${f.deadline(nextUtcDay(Date.now()))}.`;
          case "refused":
            return "Le serveur ne reconnaît pas ce lien. Demandez-\u2060en un nouveau à la personne qui vous l'a envoyé.";
        }
      },
    },
    /** La personne qui a fait la demande rouvre le lien qu'elle a envoyé : elle peut la retrouver. */
    own: {
      /** Tant que personne n'a répondu : la page sert d'abord à qui l'on demande. */
      waiting: {
        question: "C'est vous qui avez fait cette demande\u00a0?",
        body: "Personne n'a encore répondu. Retrouvez votre demande avec votre passkey ou votre phrase de passe.",
      },
      answered: {
        question: "C'est vous qui avez fait cette demande\u00a0?",
        body: "Ouvrez la réponse avec votre passkey ou votre phrase de passe.",
      },
      /** À la place de `body` : quelqu'un qui a ce lien s'est trompé de phrase trop de fois. */
      spent,
      /** De même : l'appli où l'on a rouvert ce lien l'affiche dans son propre navigateur, qui ne connaît pas les passkeys. */
      elsewhere: "Ce navigateur ne sait pas se servir de votre passkey. Ouvrez ce lien dans un autre, comme Safari ou Chrome.",
      passkey: "Ouvrir avec ma passkey",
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
            return `Ce n'est pas la bonne phrase de passe. Il vous reste ${problem.attemptsLeft}\u00a0${problem.attemptsLeft > 1 ? "essais" : "essai"}, puis votre phrase de passe ne marchera plus.`;
          default:
            return watched(problem.name);
        }
      },
    },
    discover: `À propos de ${name.display}`,
    /** Pourquoi on ne peut pas répondre, et ce que la personne peut faire. */
    end(phase: AnswerEnd): { lead: string; soft: string; body: string } {
      switch (phase.name) {
        case "damaged":
          return {
            lead: "Ce lien est abîmé.",
            soft: "Il a dû être mal copié.",
            body: "Copiez à nouveau le lien en entier, jusqu'au dernier caractère, depuis le message d'origine, puis ouvrez-\u2060le.",
          };
        case "unsafe":
          return {
            lead: "Ce lien n'est pas sûr.",
            soft: "Rien n'a été envoyé.",
            body: "Ce lien ne correspond pas à la demande enregistrée chez nous. Quelqu'un d'autre aurait pu lire votre réponse. Prévenez la personne qui vous l'a envoyé, et demandez-\u2060lui-\u2060en un nouveau.",
          };
        case "closed":
          break;
      }
      const lost = phase.lost ? "Votre secret n'est pas parti. " : "";
      switch (phase.reason) {
        case "answered":
          return {
            lead: "Ce lien a déjà servi",
            soft: "à envoyer une réponse.",
            body: `${lost}Si cette réponse n'est pas de vous, quelqu'un a répondu à votre place. Prévenez la personne qui vous a envoyé ce lien, et demandez-\u2060lui-\u2060en un nouveau.`,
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
            lead: "Il est trop tard",
            soft: "pour répondre.",
            body: `${lost}La demande est restée ouverte ${life}. Si la personne qui vous a envoyé ce lien attend toujours ce secret, demandez-\u2060lui un nouveau lien.`,
          };
        case "unknown":
          return {
            lead: "Il ne reste aucune trace",
            soft: "de cette demande.",
            body: `${lost}Elle est terminée depuis longtemps. Si la personne qui vous a envoyé ce lien attend toujours ce secret, demandez-\u2060lui un nouveau lien.`,
          };
      }
    },
  };
}

export type AnswerMessages = ReturnType<typeof answerFr>;
