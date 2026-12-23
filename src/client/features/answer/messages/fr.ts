import { projectConfig } from "../../../../project/config/index";
import { nextUtcDay } from "../../../../shared/day";
import type { WatchProblem } from "../../../core/watch";
import type { Format } from "../../../i18n/format";
import type { AnswerEnd } from "../store";

/**
 * Les textes de la personne à qui l'on demande un secret, en français : la référence des autres
 * langues. Elle ne connaît sans doute pas le service, et quelqu'un se fait peut-être passer pour
 * un autre : la page le lui dit avant tout, et n'affiche aucun texte écrit par qui demande.
 */
export function answerFr(f: Format) {
  const { limits, name } = projectConfig;
  const life = f.duration(limits.requestSeconds);
  return {
    /** La réponse du serveur tarde. */
    checking: "Vérification…",
    writing: { lead: "On vous demande un secret.", soft: "Vérifiez d'abord qui demande." },
    caution: {
      title: "Connaissez-vous la personne qui vous a envoyé ce lien\u00a0?",
      body: "Nous ne savons pas qui elle est. Aucune banque, aucune administration, aucun livreur ne demande un mot de passe ou un code de cette façon. Au moindre doute, appelez-\u2060la avant de répondre.",
    },
    /** Le serveur n'a jamais répondu : on ne sait rien de la demande. */
    unreachable: { lead: "Impossible de vérifier.", soft: "Pour le moment.", retry: "Réessayer" },
    problem(problem: WatchProblem): string {
      switch (problem) {
        case "network":
          return "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.";
        case "blocked":
          return "Le service a refusé cette demande. Réessayez dans un moment, ou depuis une autre connexion.";
        case "quota":
          return `Le service a atteint sa limite du jour. Revenez ${f.deadline(nextUtcDay(Date.now()))}.`;
        case "refused":
          return "Le serveur ne reconnaît pas ce lien.";
      }
    },
    undelivered: {
      lead: "Votre réponse n'est pas partie.",
      soft: "Vous pouvez réessayer.",
      /** Dans le pli, au-dessus du cachet. */
      label: "Secret chiffré, pas encore envoyé",
      retry: "Réessayer",
      retrying: "Envoi…",
      problem(problem: WatchProblem): string {
        switch (problem) {
          case "network":
            return "La connexion a lâché. Réessayez sans fermer cette page\u00a0: votre secret est prêt.";
          case "blocked":
            return "Le service a refusé cet envoi. Réessayez dans un moment, sans fermer cette page.";
          case "quota":
            return `Le service a atteint sa limite du jour. Gardez cette page ouverte, et réessayez ${f.deadline(nextUtcDay(Date.now()))}.`;
          case "refused":
            return "Le serveur ne reconnaît pas ce lien. Demandez-en un nouveau à la personne qui vous l'a envoyé.";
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
            lead: "Cette demande n'est pas sûre.",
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
            lead: "Quelqu'un a déjà répondu.",
            soft: "Ce lien ne sert qu'une fois.",
            body: `${lost}Si cette réponse n'est pas de vous, prévenez la personne qui vous a envoyé ce lien\u00a0: elle a peut-être reçu un faux secret. Demandez-\u2060lui un nouveau lien.`,
          };
        case "cancelled":
          return {
            lead: "La demande est annulée.",
            soft: "Vous n'avez rien à faire.",
            body: `${lost}La personne qui vous a envoyé ce lien n'attend plus de réponse. En cas de doute, demandez-\u2060lui.`,
          };
        case "expired":
          return {
            lead: "La demande a expiré.",
            soft: "Vous ne pouvez plus répondre.",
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
