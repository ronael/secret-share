import type { Erasure, Reported } from "../ports";

/** Effacer un lien qu'on a signalé. */
export function reportFr() {
  return {
    title: "Un lien signalé",
    body: "Collez le lien qu'on vous signale. La page n'en garde que l'identifiant, jamais la clé, et tout s'efface sans être ouvert.",
    field: "Lien ou message reçu",
    placeholder: "https://…/#v1.…",
    hint: "Un lien de secret, de suivi ou de demande, ou tout le message qui le contient.",
    unreadable: "Aucun lien de ce genre dans ce texte.",
    found: { secret: "Secret reconnu", request: "Demande de secret reconnue" },
    warning: {
      secret: "Une fois effacé, plus personne ne pourra l'ouvrir.",
      request: "Une fois effacée, plus personne ne pourra y répondre. Une réponse déjà envoyée sera perdue.",
    },
    erase: { secret: "Effacer ce secret", request: "Effacer cette demande" },
    erasing: "Effacement…",
    other: "Un autre lien",
    /** Ce qui s'est passé, puis ce que cela change. */
    outcome(kind: Reported["kind"], { erased, reason }: Erasure): { lead: string; body: string } {
      // Un identifiant seul ne dit pas ce qu'il désigne : seule une demande peut être annulée.
      if (kind === "request" || reason === "cancelled") {
        if (erased) return { lead: "Demande effacée.", body: "Son lien ne permet plus d'y répondre. Vous pouvez répondre à la personne qui l'a signalé." };
        if (reason === "cancelled") return { lead: "Rien à faire, la demande est déjà annulée.", body: "La personne qui l'a faite l'a annulée, ou vous l'aviez déjà effacée." };
        if (reason === "expired") return { lead: "Rien à faire, la demande a expiré.", body: "Le service l'avait déjà effacée à son échéance." };
        return { lead: "Aucune demande à cet identifiant.", body: "Elle n'a jamais existé, ou elle a disparu depuis plus de 30\u00a0jours." };
      }
      if (erased) return { lead: "Effacé, sans avoir été lu.", body: "Le lien ne mène plus à rien. Vous pouvez répondre à la personne qui l'a signalé." };
      switch (reason) {
        case "opened":
          return { lead: "Trop tard, il a déjà été ouvert.", body: "Personne d'autre ne peut plus le lire, et le service en efface le contenu." };
        case "unreceived":
          return { lead: "Il a déjà été ouvert, puis effacé.", body: "La page qui l'a ouvert n'a pas tout reçu, et le délai pour recommencer est passé." };
        case "expired":
          return { lead: "Rien à faire, il a expiré.", body: "Le service l'avait déjà effacé à son échéance, sans que personne l'ait lu." };
        case "withdrawn":
          return { lead: "Rien à faire, il est déjà effacé.", body: "La personne qui l'a créé l'a effacé elle-même." };
        case "attempts":
          return { lead: "Rien à faire, il est déjà détruit.", body: "Il l'a été après trop d'essais, ou parce que vous l'aviez déjà effacé." };
        case null:
          return { lead: "Aucun secret à cet identifiant.", body: "Il n'a jamais existé, ou il a disparu depuis plus de 30\u00a0jours." };
      }
    },
  };
}

export type ReportMessages = ReturnType<typeof reportFr>;
