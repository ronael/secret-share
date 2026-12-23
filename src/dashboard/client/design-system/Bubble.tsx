import { AnimatePresence, m } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../../client/design-system/cn";
import { EASE_EXIT, EASE_OUT } from "../../../client/design-system/motion";

export interface BubbleProps {
  /** Où est le point regardé dans la largeur, de 0 à 1 ; null referme la bulle. */
  readonly at: number | null;
  readonly children: ReactNode;
  /** Où elle se tient dans la hauteur du graphique. */
  readonly place: string;
  readonly className?: string;
}

/**
 * La bulle d'un graphique : une surface d'encre, à côté du point regardé plutôt que dessus, et du
 * côté où il y a la place. Un espace la tient à distance du bord ; il se resserre quand la place
 * manque, et la bulle ne déborde jamais du graphique. Un lecteur d'écran lit la même chose sur le
 * curseur (`useInspect`).
 */
export function Bubble({ at, children, place, className }: BubbleProps) {
  return (
    <AnimatePresence>
      {at === null ? null : (
        <m.div
          key="bulle"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.12, ease: EASE_OUT } }}
          exit={{ opacity: 0, transition: { duration: 0.18, ease: EASE_EXIT } }}
          className={cn("pointer-events-none absolute inset-x-0 z-10 flex items-start", at > 0.5 && "flex-row-reverse", place)}
        >
          <span style={{ flexBasis: `calc(${Math.min(at, 1 - at) * 100}% + 0.875rem)` }} />
          <div className={cn("ink-surface shrink-0 rounded-field px-3.5 py-3 text-sm leading-snug shadow-window", className)}>{children}</div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
