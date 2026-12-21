import { m } from "motion/react";
import { cn } from "./cn";
import { Icon } from "./Icon";
import { EASE_EXIT, EASE_OUT } from "./motion";

const SIZES = {
  /** Dans un champ, devant ce qu'on y saisit. */
  sm: { disc: "size-8", icon: "size-[1.125rem]" },
  /** Au centre du pli, avec son halo. */
  md: {
    disc: "size-16 shadow-[0_0_0_8px_color-mix(in_oklab,var(--seal)_18%,transparent),0_8px_24px_-6px_color-mix(in_oklab,var(--seal)_60%,transparent)]",
    icon: "size-7",
  },
} as const;

/**
 * Le cachet posé au centre du pli. Il palpite pendant une ouverture et, placé dans
 * un <AnimatePresence>, se dissout en grandissant quand le pli s'ouvre.
 */
export function SealBadge({ opening, size = "md" }: { opening: boolean; size?: keyof typeof SIZES }) {
  return (
    <m.span
      aria-hidden="true"
      initial={{ scale: 1, opacity: 1 }}
      animate={
        opening
          ? { scale: [1, 1.06, 1], transition: { duration: 1.1, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY } }
          : { scale: 1, transition: { duration: 0.3, ease: EASE_OUT } }
      }
      exit={{ scale: 1.3, opacity: 0, filter: "blur(6px)", transition: { duration: 0.26, ease: EASE_EXIT } }}
      className={cn("relative grid place-items-center rounded-full bg-seal text-seal-foreground", SIZES[size].disc)}
    >
      <Icon name={opening ? "unlock" : "lock"} className={SIZES[size].icon} strokeWidth={1.9} />
    </m.span>
  );
}
