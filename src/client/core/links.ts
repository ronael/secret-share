/**
 * Quitter une page sans rien y laisser. Safari en prend une photo au moment où on part, et
 * le geste de « Retour » la montre : un secret ouvert, ou un lien créé, y resterait lisible.
 * Chaque lien du site suit donc l'une de ces deux règles (test/node/architecture.test.ts).
 */
import type { MouseEvent } from "react";

/** Vers un autre site : un nouvel onglet. Cette page reste ouverte, avec ce qu'elle montre. */
export const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Vers une page d'ici : elle prend la place de celle-ci dans l'historique de l'onglet. */
export const IN_PLACE = {
  onClick(event: MouseEvent<HTMLAnchorElement>): void {
    // Avec une touche enfoncée, la personne demande un nouvel onglet ou une fenêtre : au navigateur de faire.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.location.replace(event.currentTarget.href);
  },
} as const;
