import { AnimatePresence, m, useIsPresent } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "./motion";

const FACE = {
  initial: { opacity: 0, filter: "blur(3px)" },
  // L'ancien s'efface d'abord un peu : deux contenus différents ne se lisent jamais ensemble.
  animate: { opacity: 1, filter: "blur(0px)", transition: { duration: 0.26, delay: 0.07, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, filter: "blur(3px)", transition: { duration: 0.18, ease: EASE_EXIT } },
};

export interface CrossfadeProps {
  /** Change quand le contenu change : l'ancien s'efface pendant que le nouveau arrive. */
  id: string;
  children: ReactNode;
  className?: string;
  faceClassName?: string | undefined;
}

/**
 * Un contenu qui en remplace un autre à la même place, autant de fois qu'il le faut.
 * Pour deux contenus connus d'avance, dans une case qui ne doit pas bouger : `Swap`.
 */
export function Crossfade({ id, children, className, faceClassName }: CrossfadeProps) {
  return (
    <div className={cn("grid", className)}>
      <AnimatePresence initial={false}>
        <Face key={id} className={faceClassName}>
          {children}
        </Face>
      </AnimatePresence>
    </div>
  );
}

function Face({ children, className }: { children: ReactNode; className: string | undefined }) {
  const present = useIsPresent();
  return (
    <m.div
      variants={FACE}
      initial="initial"
      animate="animate"
      exit="exit"
      // Celui qui part ne se lit déjà plus : une annonce ne redit pas l'ancien texte avant le nouveau.
      aria-hidden={!present || undefined}
      // Il ne compte plus non plus dans la hauteur : le bloc prend tout de suite celle du nouveau.
      className={cn("col-start-1 row-start-1 min-w-0", !present && "h-0", className)}
    >
      {children}
    </m.div>
  );
}
