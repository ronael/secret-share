import type { CheckState } from "../../core/check";
import type { BoardFormat } from "../../i18n/format";
import type { Verdict } from "../verdict";

type Problem = Extract<Verdict, { name: "problem" }>;

/** Le cadre du tableau, et sa phrase du haut. */
export function appFr(format: BoardFormat) {
  /** Ce qu'il faut savoir de plus, à côté du problème le plus pressant. */
  const REST = { fine: "Le reste va bien.", pending: "La vérification du reste est en cours.", unknown: "Et tout n'a pas pu être vérifié." } satisfies Record<Problem["rest"], string>;
  function rest(said: Problem): string {
    if (said.others === 0) return REST[said.rest];
    return said.others === 1 ? "Un autre point est à regarder." : `${said.others}\u00a0autres points sont à regarder.`;
  }

  /** `worst` : le libellé du problème le plus pressant, sans point. */
  function verdict(said: Verdict, worst: string): { lead: string; soft: string } {
    switch (said.name) {
      case "checking":
        return { lead: "Vérification en cours.", soft: "Un instant." };
      case "session":
        return { lead: "Votre session a expiré.", soft: "Reconnectez-vous pour voir les chiffres." };
      case "unreachable":
        return { lead: "Impossible de vérifier.", soft: "Rien n'a répondu pour l'instant." };
      case "problem":
        return { lead: `${worst}.`, soft: rest(said) };
      case "offline":
        return { lead: "Pas encore en ligne.", soft: "Ce tableau se remplira à la mise en ligne." };
      case "partial":
        return { lead: "Rien d'anormal.", soft: "Mais tout n'a pas pu être vérifié." };
      case "fine":
        return { lead: "Tout va bien.", soft: "Rien ne demande votre attention." };
    }
  }

  return {
    title: "Tableau de bord",
    verdict,
    checks: "Points surveillés",
    /** Dit par les lecteurs d'écran à la place des icônes. */
    states: { pending: "en cours", unknown: "sans réponse", later: "plus tard", fine: "bon", problem: "à regarder" } satisfies Record<CheckState, string>,
    unanswered: "pas de réponse",
    signIn: "Se reconnecter",
    updated: (at: number) => `Mis à jour à ${format.time(at)}`,
    stale: (at: number) => `Sans réponse depuis ${format.time(at)}`,
    refresh: { idle: "Actualiser", busy: "Actualisation en cours", done: "À jour" },
    links: { label: "Raccourcis", site: "Voir le site", code: "Code source", cloudflare: "Cloudflare", signOut: "Se déconnecter" },
    example: "Données d'exemple",
  };
}

export type AppMessages = ReturnType<typeof appFr>;
