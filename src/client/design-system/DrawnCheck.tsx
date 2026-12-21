import { m } from "motion/react";
import { cn } from "./cn";
import { EASE_OUT } from "./motion";

/** La coche d'un geste réussi : elle se trace quand `drawn` devient vrai, et s'efface une fois sa face cachée. */
export function DrawnCheck({ drawn, className }: { drawn: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
    >
      <m.path
        d="M5 12l5 5l10 -10"
        initial={false}
        animate={{ pathLength: drawn ? 1 : 0 }}
        transition={drawn ? { duration: 0.28, delay: 0.06, ease: EASE_OUT } : { duration: 0, delay: 0.2 }}
      />
    </svg>
  );
}
