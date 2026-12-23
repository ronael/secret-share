import type { Erasure } from "../ports";

/** Effacer un lien qu'on a signalé. */
export function reportFr() {
  return {
    title: "Un lien signalé",
    body: "Collez le lien qu'on vous signale. La page n'en garde que l'identifiant, jamais la clé, et le secret est effacé sans être ouvert.",
    field: "Lien ou message reçu",
    placeholder: "https://…/#v1.…",
    hint: "Un lien de secret, un lien de suivi, ou tout le message qui le contient.",
    unreadable: "Aucun lien de secret dans ce texte.",
    found: "Secret reconnu",
    warning: "Une fois effacé, plus personne ne pourra l'ouvrir.",
    erase: "Effacer ce secret",
    erasing: "Effacement…",
    other: "Un autre lien",
    /** Ce qui s'est passé, puis ce que cela change. */
    outcome({ erased, reason }: Erasure): { lead: string; body: string } {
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
