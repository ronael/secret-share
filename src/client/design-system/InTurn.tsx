import { AnimatePresence, m } from "motion/react";
import type { ReactNode } from "react";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "./motion";

const FADE = {
  initial: { opacity: 0, filter: "blur(4px)" },
  animate: { opacity: 1, filter: "blur(0px)", transition: { duration: 0.3, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, filter: "blur(4px)", transition: { duration: 0.2, ease: EASE_EXIT } },
};

export interface InTurnProps {
  /** Change quand le contenu change. */
  id: string;
  children: ReactNode;
  className?: string;
}

/** Un titre ou un écran qui en remplace un autre : l'ancien s'efface tout à fait, puis le nouveau arrive. Pour qu'ils se croisent : `Crossfade`. */
export function InTurn({ id, children, className }: InTurnProps) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div key={id} variants={FADE} initial="initial" animate="animate" exit="exit" className={className}>
        {children}
      </m.div>
    </AnimatePresence>
  );
}
