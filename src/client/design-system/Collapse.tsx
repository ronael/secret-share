import { AnimatePresence, m } from "motion/react";
import type { ReactNode } from "react";
import { EASE_EXIT, EASE_OUT } from "./motion";

/**
 * Contenu qui s'ouvre en glissant et se referme jusqu'à disparaître.
 * Le contenu porte son propre espacement (padding), pour que la hauteur
 * repliée soit vraiment nulle.
 *
 * Seul le mouvement coupe le contenu, et seulement en hauteur : une fois ouvert,
 * ses anneaux de focus et ses ombres restent entiers. `clip`, à la différence
 * de `hidden`, ne fait pas du bloc une zone qui défile : un champ qui prend le
 * focus pendant l'ouverture ne s'y décale pas.
 */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <m.div
          key="contenu"
          initial={{ height: 0, opacity: 0, overflowY: "clip" }}
          animate={{
            height: "auto",
            opacity: 1,
            // Motion n'écrit `transitionEnd` dans la page que pour une valeur qu'il anime déjà.
            overflowY: "clip",
            transition: { height: { duration: 0.32, ease: EASE_OUT }, opacity: { duration: 0.24, delay: 0.06, ease: EASE_OUT } },
            transitionEnd: { overflowY: "visible" },
          }}
          exit={{
            height: 0,
            opacity: 0,
            overflowY: "clip",
            transition: { height: { duration: 0.24, ease: EASE_EXIT }, opacity: { duration: 0.18, ease: EASE_EXIT } },
          }}
        >
          {children}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
