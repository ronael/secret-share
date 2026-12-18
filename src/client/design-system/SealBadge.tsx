import { m } from "motion/react";
import { cn } from "./cn";
import { Icon } from "./Icon";

/**
 * Le cachet posé au centre du pli. Il palpite pendant une ouverture et se
 * dissout quand le secret est lu.
 */
export function SealBadge({ state, className }: { state: "sealed" | "opening" | "broken"; className?: string }) {
  return (
    <m.span
      aria-hidden="true"
      initial={false}
      animate={
        state === "broken"
          ? { scale: 1.25, opacity: 0, filter: "blur(6px)" }
          : state === "opening"
            ? { scale: [1, 1.06, 1], opacity: 1, filter: "blur(0px)" }
            : { scale: 1, opacity: 1, filter: "blur(0px)" }
      }
      transition={
        state === "opening"
          ? { scale: { duration: 1.1, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY } }
          : { duration: 0.36, ease: [0.23, 1, 0.32, 1] }
      }
      className={cn(
        "relative grid size-16 place-items-center rounded-full bg-seal text-seal-foreground",
        "shadow-[0_0_0_8px_color-mix(in_oklab,var(--seal)_18%,transparent),0_8px_24px_-6px_color-mix(in_oklab,var(--seal)_60%,transparent)]",
        className,
      )}
    >
      <Icon name={state === "sealed" ? "lock" : "unlock"} className="size-7" strokeWidth={1.9} />
    </m.span>
  );
}
