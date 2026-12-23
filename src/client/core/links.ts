/**
 * Quitter une page sans rien y laisser. Safari en prend une photo au moment où on part, et
 * le geste de « Retour » la montre : un secret ouvert, ou un lien créé, y resterait lisible.
 * Chaque lien du site suit donc l'une de ces trois règles (test/node/architecture.test.ts).
 */
import type { MouseEvent } from "react";

/** Vers un autre site : un nouvel onglet. Cette page reste ouverte, avec ce qu'elle montre. */
export const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Vers une page d'ici : elle prend la place de celle-ci dans l'historique de l'onglet. */
export const IN_PLACE = plainClick((link) => window.location.replace(link.href));

/** Vers cette page-ci, dans une autre langue : `change` s'en charge, et on ne la quitte pas. */
export function onThisPage(change: () => void) {
  return plainClick(change);
}

/** Un clic ordinaire. Avec une touche enfoncée, la personne demande un nouvel onglet ou une fenêtre : au navigateur de faire. */
function plainClick(action: (link: HTMLAnchorElement) => void) {
  return {
    onClick(event: MouseEvent<HTMLAnchorElement>): void {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      action(event.currentTarget);
    },
  } as const;
}
