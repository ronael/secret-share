import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { projectConfig } from "../../project/config/index";
import { cn } from "./cn";
import { EASE_OUT } from "./motion";

/** Le clin d'œil : l'iris se ferme vite, reste fermé un instant, puis se rouvre et se pose. */
const WINK: Keyframe[] = [
  { transform: "scaleY(1)", easing: "cubic-bezier(0.55, 0, 1, 0.45)" },
  { transform: "scaleY(0.08)", offset: 0.38 },
  { transform: "scaleY(0.08)", offset: 0.55, easing: `cubic-bezier(${EASE_OUT.join(", ")})` },
  { transform: "scaleY(1)" },
];
const WINK_MS = 280;

interface MarkProps {
  className?: string;
  /** Chaque hausse fait un clin d'œil. */
  winks?: number;
}

/** La marque du site : l'œil fermé à clé chez l'officiel, un cadenas partout ailleurs (`projectConfig.logo`). */
export function Mark(props: MarkProps) {
  return projectConfig.logo === "eye" ? <LockedEye {...props} /> : <Padlock {...props} />;
}

/** Un cadenas comme un autre : il dit à quoi sert le site, pas chez qui l'on est. Le même dessin que src/server/public/favicon.svg. */
function Padlock({ className }: MarkProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" className={cn("shrink-0", className ?? "size-7")}>
      <path d="M4 8V5A4 4 0 0 1 12 5V8" strokeWidth="2" className="fill-none stroke-foreground" />
      <rect x="2" y="7" width="12" height="9" rx="2" className="fill-foreground" />
      <path d="M8 10.5V12.5" strokeWidth="2" strokeLinecap="round" className="stroke-background" />
    </svg>
  );
}

/** La pastille d'ambre et son 1, au centre de l'œil. La tasse (Cup.tsx) porte la même. */
export function SealedOne() {
  return (
    <>
      <circle cx="12" cy="16.481" r="5.633" className="fill-seal" />
      <path
        d="M11.635 12.577A1.418 1.418 0 0 1 13.905 13.712V19.25A1.418 1.418 0 0 1 11.068 19.25V17.255A.675 .675 0 0 0 10.282 16.589A1.27 1.27 0 0 1 9.311 14.321Z"
        className="fill-seal-foreground"
      />
    </>
  );
}

/**
 * Un œil fermé à clé, dont la pupille est un 1. Le cadenas garde le secret
 * jusqu'à son destinataire, le 1 dit qu'il ne se lit qu'une fois.
 * L'encre dessine l'anse et l'œil, l'ambre fait l'iris : seul, il serait trop pâle sur le papier.
 * public/favicon.svg en reprend le dessin, calé sur la grille de 16 pixels.
 *
 * Un clin d'œil commencé va jusqu'au bout, et en mouvement réduit l'œil reste ouvert.
 */
function LockedEye({ className, winks = 0 }: MarkProps) {
  const iris = useRef<SVGGElement>(null);
  const played = useRef(winks);
  const reduce = useReducedMotion() ?? false;
  useEffect(() => {
    if (winks === played.current) return;
    played.current = winks;
    const element = iris.current;
    if (reduce || element === null || element.getAnimations().length > 0) return;
    element.animate(WINK, { duration: WINK_MS });
  }, [winks, reduce]);
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("shrink-0", className ?? "size-7")}>
      <path d="M4.97 11.593V7.03A7.03 7.03 0 0 1 19.03 7.03V11.593H16.12V7.03A4.12 4.12 0 0 0 7.88 7.03V11.593Z" className="fill-foreground" />
      <path
        d="M12 8.962C5.79 8.962 1.036 14.532 1.036 16.481C1.036 18.431 5.79 24 12 24C18.21 24 22.964 18.431 22.964 16.481C22.964 14.532 18.21 8.962 12 8.962Z"
        className="fill-foreground"
      />
      <g ref={iris} className="origin-center [transform-box:fill-box]">
        <SealedOne />
      </g>
    </svg>
  );
}
