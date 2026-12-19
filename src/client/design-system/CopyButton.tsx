import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./Button";
import { cn } from "./cn";
import { Icon } from "./Icon";
import { SPRING_SWAP, UNFILTERED } from "./motion";
import { Swap } from "./Swap";

export interface CopyButtonProps {
  /** Texte à copier, lu au moment du clic. */
  value: () => string;
  label: string;
  /** Le libellé une fois copié (« Copié ») : le design system ne porte aucun texte. */
  copiedLabel: string;
  /** Phrase annoncée aux lecteurs d'écran une fois copié. */
  copiedAnnouncement: string;
  /** Appelé après une copie réussie, pour la suite du geste (un conseil, par exemple). */
  onCopied?: () => void;
  /** Si le presse-papiers refuse : sélectionner le texte pour une copie à la main. */
  onFallback?: () => void;
  fallbackAnnouncement?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

const ICON = {
  initial: { opacity: 0, scale: 0.25, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transitionEnd: UNFILTERED },
  exit: { opacity: 0, scale: 0.25, filter: "blur(4px)" },
};

/**
 * Copie et le confirme : l'icône se fond en une coche qui se trace, le
 * libellé passe à « Copié », puis tout revient au bout de deux secondes.
 */
export function CopyButton({
  value,
  label,
  copiedLabel,
  copiedAnnouncement,
  onCopied,
  onFallback,
  fallbackAnnouncement = "",
  variant = "primary",
  size = "lg",
  className,
}: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "selected">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = (next: "copied" | "selected") => {
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), next === "copied" ? 2000 : 4000);
  };

  const copied = state === "copied";
  const iconSize = size === "lg" ? "size-5" : "size-[1.125rem]";
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value());
            settle("copied");
            onCopied?.();
          } catch {
            onFallback?.();
            settle("selected");
          }
        }}
        className={buttonClass(variant, size, cn("gap-2", className))}
      >
        <span aria-hidden="true" className={cn("relative grid place-items-center", iconSize)}>
          <AnimatePresence initial={false}>
            <m.span
              key={copied ? "check" : "copy"}
              variants={ICON}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={SPRING_SWAP}
              className="absolute inset-0 grid place-items-center"
            >
              {copied ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={iconSize}>
                  <m.path d="M5 12l5 5l10 -10" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.28, delay: 0.06, ease: [0.23, 1, 0.32, 1] }} />
                </svg>
              ) : (
                <Icon name="copy" className={iconSize} />
              )}
            </m.span>
          </AnimatePresence>
        </span>
        <Swap showAlt={copied} main={<span>{label}</span>} alt={<span>{copiedLabel}</span>} />
      </button>
      {/* Hors du bouton : l'annonce ne se mêle pas à son nom. */}
      <span aria-live="polite" className="sr-only">
        {state === "copied" ? copiedAnnouncement : state === "selected" ? fallbackAnnouncement : ""}
      </span>
    </>
  );
}
