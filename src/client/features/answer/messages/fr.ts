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
        return "Ce site a reçu trop de visites depuis votre connexion internet en peu de temps. Attendez une minute, puis réessayez.";
      case "blocked":
        return "Ce site bloque en ce moment les visites depuis votre connexion internet, pour se protéger des abus. Réessayez plus tard, ou depuis une autre connexion.";
      case "quota":
        return `Le service a reçu trop de visites aujourd'hui. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}.`;
      case "refused":
        return "Le serveur ne reconnaît pas ce lien. Rouvrez-\u2060le depuis le message d'origine.";
    }
  };
  const spent =
    "Il y a eu trop d'essais, et votre phrase de passe ne marche plus. Il vous reste votre lien privé, ou votre passkey si vous en avez ajouté une. Sans l'un ni l'autre, créez une nouvelle demande.";
  return {
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    /** Une seule phrase, coupée en deux lignes : la question « qui demande ? » vient juste en dessous. */
    writing: { title: "On vous demande un fichier ou un mot de passe", lead: "On vous demande un fichier", soft: "ou un mot de passe." },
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
      lead: "L'envoi a peut-\u2060être échoué.",
      soft: "Vous pouvez réessayer.",
      /** Dans le pli, au-dessus du cachet. */
      label: "Secret chiffré, prêt à être renvoyé",
      retry: "Réessayer",
      retrying: "Envoi…",
      problem(problem: WatchProblem): string {
        switch (problem) {
          case "network":
            return "La connexion ou le serveur a lâché. Réessayez sans fermer cette page, votre secret n'est pas perdu.";
          case "server":
            return "Le service a un problème. Réessayez dans un moment sans fermer cette page, votre secret n'est pas perdu.";
          case "throttled":
            return "Ce site a reçu trop de visites depuis votre connexion internet en peu de temps. Attendez une minute, puis réessayez sans fermer cette page.";
          case "blocked":
            return "Ce site bloque en ce moment les visites depuis votre connexion internet, pour se protéger des abus. Réessayez plus tard, sans fermer cette page.";
          case "quota":
            return `Le service a reçu trop de visites aujourd'hui. Il rouvre ${f.deadline(nextUtcDay(Date.now()))}. Gardez cette page ouverte, et réessayez à ce moment-\u2060là.`;
          case "refused":
            return "Le serveur ne reconnaît pas ce lien. Demandez-\u2060en un nouveau à la personne qui vous l'a envoyé.";
        }
      },
    },
    /** La personne qui a fait la demande rouvre le lien qu'elle a envoyé : elle peut la retrouver. */
    own: {
      /** Tant que personne n'a répondu : la page sert d'abord à qui l'on demande. Les moyens s'affichent dessous, on ne les nomme pas ici : il n'y en a parfois qu'un. */
      waiting: {
        question: "C'est vous qui avez fait cette demande\u00a0?",
        body: "Personne n'a encore répondu. Vous pouvez rouvrir votre demande ici.",
      },
      answered: {
        question: "C'est vous qui avez fait cette demande\u00a0?",
        // La demande reste « répondue » même une fois sa réponse lue : la page ne sait pas s'il reste quelque chose à ouvrir.
        body: "Vous pouvez ouvrir la réponse ici, si personne ne l'a encore ouverte.",
      },
      /** À la place de `body` : la phrase n'ouvre plus rien. */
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
            return "Rien n'a été ouvert. Réessayez sur un appareil où se trouve votre passkey.";
          case "unsupported":
            return "Ce navigateur ne permet pas d'utiliser une passkey ici. Essayez dans un autre, ou avec votre lien privé.";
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
            body: "Il ne correspond pas à la demande enregistrée chez nous. Si vous aviez répondu, quelqu'un d'autre aurait pu lire votre réponse. Prévenez la personne qui vous l'a envoyé, et demandez-\u2060lui un nouveau lien.",
          };
        case "closed":
          break;
      }
      const lost = phase.lost ? "Votre secret n'a pas été transmis. " : "";
      switch (phase.reason) {
        case "answered":
          return {
            lead: "Ce lien a déjà servi",
            soft: "à envoyer une réponse.",
            // Lu aussi par qui a fait la demande, et revient par ce lien : cette réponse n'est pas de lui, et tout va bien.
            body: phase.lost
              ? "Votre secret n'a pas été transmis, car une réponse était déjà arrivée. Si elle n'est pas de vous, prévenez la personne qui vous a envoyé ce lien, et demandez-\u2060lui un nouveau lien."
              : "Si c'était à vous de répondre et que vous ne l'avez pas fait, quelqu'un a répondu à votre place. Prévenez la personne qui vous a envoyé ce lien, et demandez-\u2060lui un nouveau lien.",
          };
        case "cancelled": {
          // Une demande qui a sa réponse ne s'annule plus que sur signalement : ce qu'on y a répondu est peut-être chez un escroc.
          const answered = phase.lost
            ? ""
            : " Si vous lui aviez déjà répondu, changez le mot de passe que vous aviez envoyé, et effacez votre réponse avec votre lien de suivi si personne ne l'a encore ouverte.";
          return {
            lead: "Demande annulée.",
            soft: "On ne peut plus y répondre.",
            // De même, on ne renvoie pas vers la personne qui a envoyé ce lien.
            body: `${lost}La personne qui vous a envoyé ce lien a annulé sa demande, ou nous l'avons effacée parce que quelqu'un nous l'a signalée. Si vous ne connaissez pas cette personne, n'ouvrez plus rien de sa part.${answered}`,
          };
        }
        case "expired":
          return {
            // Elle a pu se fermer plus tôt, par une réponse qui a expiré depuis : on ne dit pas qu'elle est restée ouverte tout ce temps.
            lead: "Cette demande est fermée.",
            soft: "On ne peut plus y répondre.",
            body: `${lost}Une demande reste ouverte ${life}, ou jusqu'à la première réponse. Si la personne qui vous a envoyé ce lien attend toujours votre réponse, demandez-\u2060lui un nouveau lien.`,
          };
        case "unknown":
          return {
            lead: "Il ne reste aucune trace",
            soft: "de cette demande.",
            body: `${lost}Cette demande est terminée depuis longtemps. Si la personne qui vous a envoyé ce lien attend toujours votre réponse, demandez-\u2060lui un nouveau lien.`,
          };
      }
    },
  };
}

export type AnswerMessages = ReturnType<typeof answerFr>;
