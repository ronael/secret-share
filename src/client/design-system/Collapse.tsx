import { AnimatePresence, m } from "motion/react";
import type { ReactNode } from "react";
import { EASE_EXIT, EASE_OUT } from "./motion";

/**
 * Contenu qui s'ouvre en glissant et se referme jusqu'à disparaître.
 * Le contenu porte son propre espacement (padding), pour que la hauteur
 * repliée soit vraiment nulle.
 */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <m.div
          key="contenu"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1, transition: { height: { duration: 0.32, ease: EASE_OUT }, opacity: { duration: 0.24, delay: 0.06, ease: EASE_OUT } } }}
          exit={{ height: 0, opacity: 0, transition: { height: { duration: 0.24, ease: EASE_EXIT }, opacity: { duration: 0.18, ease: EASE_EXIT } } }}
          className="overflow-hidden"
        >
          {children}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
