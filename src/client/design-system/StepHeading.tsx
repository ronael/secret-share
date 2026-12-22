import { AnimatePresence, m } from "motion/react";
import { AutoHeight } from "./AutoHeight";
import { Heading, type HeadingProps } from "./Heading";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "./motion";

const FADE = {
  initial: { opacity: 0, filter: "blur(4px)" },
  animate: { opacity: 1, filter: "blur(0px)", transition: { duration: 0.3, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, filter: "blur(4px)", transition: { duration: 0.2, ease: EASE_EXIT } },
};

export interface StepHeadingProps extends HeadingProps {
  /** Change quand l'écran passe à une autre étape, jamais avec la langue : le titre prendrait le focus. */
  step: string;
}

/** Le titre d'un écran qui avance sur place : l'ancien s'efface tout à fait, puis le nouveau arrive. */
export function StepHeading({ step, ...heading }: StepHeadingProps) {
  return (
    <AutoHeight>
      <AnimatePresence mode="wait" initial={false}>
        <m.div key={step} variants={FADE} initial="initial" animate="animate" exit="exit">
          <Heading {...heading} />
        </m.div>
      </AnimatePresence>
    </AutoHeight>
  );
}
