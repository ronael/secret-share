/**
 * Mouvements partagés. Une entrée part vite et se pose ; une sortie va
 * toujours jusqu'à la transparence totale, sur une courbe symétrique d'au
 * moins 180 ms, même quand le mouvement est réduit.
 */

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
/** Courbe symétrique des sorties. */
export const EASE_EXIT = [0.65, 0, 0.35, 1] as const;

/** Icônes et libellés qui s'échangent dans un même emplacement. */
export const SPRING_SWAP = { type: "spring", duration: 0.3, bounce: 0 } as const;

export const ENTER = { duration: 0.32, ease: EASE_OUT } as const;

/**
 * À poser en `transitionEnd` d'une entrée floutée : plus aucun filtre une fois
 * arrivée. Un `filter`, même `blur(0px)`, borne ce que floutent les surfaces en
 * verre qu'elle contient (`backdrop-filter`) et sert de cadre à ses éléments `fixed`.
 */
export const UNFILTERED = { filter: "none" } as const;
export const EXIT = { duration: 0.2, ease: EASE_EXIT } as const;

/** Ce qui paraît ou s'en va sur place, sans rien déplacer. */
export const FADE = { initial: { opacity: 0 }, animate: { opacity: 1, transition: SPRING_SWAP }, exit: { opacity: 0, transition: EXIT } };
