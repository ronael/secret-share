import { m } from "motion/react";
import type { ReactNode } from "react";
import { EASE_OUT, UNFILTERED } from "../../../design-system/motion";

/** Apparition douce quand le bloc entre à l'écran, une seule fois. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <m.div
      initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: UNFILTERED }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.7, delay, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </m.div>
  );
}
