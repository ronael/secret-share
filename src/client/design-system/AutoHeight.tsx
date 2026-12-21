import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Part doucement : le contenu qui s'en va a le temps de s'effacer avant que le bord ne le rattrape. */
const MOVE = { duration: 360, easing: "cubic-bezier(0.77, 0, 0.175, 1)" } as const;

/** Le temps, large, qu'un écran en remplace un autre (sortie, entrée). */
const STEP_MS = 1000;

export interface AutoHeightProps {
  children: ReactNode;
  className?: string | undefined;
  /**
   * Le contenu anime déjà ses propres hauteurs, ou change à la frappe : ne suivre que son
   * remplacement entier, signalé par un changement de `step`. Le reste du temps, la hauteur
   * est libre ; la suivre en plus la ferait traîner derrière lui.
   */
  step?: string;
}

/**
 * Bloc dont la hauteur suit son contenu en glissant, au lieu de sauter.
 *
 * La hauteur reste toujours celle du contenu (`auto`) ; seul un mouvement la recouvre, le
 * temps de passer de l'ancienne à la nouvelle. Le débordement n'est coupé que pendant ce
 * temps, et seulement en hauteur, pour ne pas rogner les anneaux de focus ni les ombres ;
 * `clip` ne fait pas du bloc une zone qui défile quand un champ y prend le focus.
 */
export function AutoHeight({ children, className, step }: AutoHeightProps) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(step === undefined);

  useLayoutEffect(() => {
    const outer = box.current;
    const inner = content.current;
    if (outer === null || inner === null) return;
    let known: number | null = null;
    let move: Animation | null = null;
    // Prévenu avant que l'écran ne soit peint : l'ancienne hauteur est remise sans qu'un saut se voie.
    const observer = new ResizeObserver(() => {
      const next = inner.getBoundingClientRect().height;
      const previous = known;
      known = next;
      if (previous === null || previous === next || !following.current) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const from = move === null ? previous : Number.parseFloat(getComputedStyle(outer).height);
      move?.cancel();
      const started = outer.animate([{ height: `${from}px` }, { height: `${next}px` }], MOVE);
      move = started;
      outer.style.overflowY = "clip";
      started.onfinish = () => {
        move = null;
        outer.style.overflowY = "";
      };
    });
    observer.observe(inner);
    return () => {
      observer.disconnect();
      move?.cancel();
      outer.style.overflowY = "";
    };
  }, []);

  const shownStep = useRef(step);
  useLayoutEffect(() => {
    if (step === undefined || step === shownStep.current) return;
    shownStep.current = step;
    following.current = true;
    const release = setTimeout(() => {
      following.current = false;
    }, STEP_MS);
    return () => clearTimeout(release);
  }, [step]);

  return (
    <div ref={box} className={className}>
      <div ref={content}>{children}</div>
    </div>
  );
}
