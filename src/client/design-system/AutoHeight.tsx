import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Part doucement : le contenu qui s'en va a le temps de s'effacer avant que le bord ne le rattrape. */
const MOVE = { duration: 360, easing: "cubic-bezier(0.77, 0, 0.175, 1)" } as const;

/** Le temps, large, qu'un écran en remplace un autre (sortie, entrée). */
const STEP_MS = 1000;

export interface AutoHeightProps {
  children: ReactNode;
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
 *
 * Une hauteur minimale garde la place de l'ancien contenu jusqu'au début du mouvement. Sans
 * elle, la page raccourcit le temps d'une mise en page, et le navigateur la remonte d'un
 * coup, de plusieurs centaines de pixels, si l'on était en bas.
 */
export function AutoHeight({ children, step }: AutoHeightProps) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(step === undefined);
  const known = useRef<number | null>(null);

  useLayoutEffect(() => {
    const outer = box.current;
    const inner = content.current;
    if (outer === null || inner === null) return;
    known.current = null;
    let move: Animation | null = null;
    // Prévenu avant que l'écran ne soit peint : l'ancienne hauteur est remise sans qu'un saut se voie.
    const observer = new ResizeObserver(() => {
      const next = inner.getBoundingClientRect().height;
      const previous = known.current;
      known.current = next;
      if (previous === next) return;
      const kept = following.current ? `${next}px` : "";
      if (previous === null || kept === "") {
        outer.style.minHeight = kept;
        return;
      }
      // Mouvement réduit : la hauteur change d'un coup, mais l'ancien contenu s'efface sans déborder sur la suite.
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const from = move === null ? previous : Number.parseFloat(getComputedStyle(outer).height);
      move?.cancel();
      const started = outer.animate([{ height: `${still ? next : from}px` }, { height: `${next}px` }], MOVE);
      move = started;
      outer.style.overflowY = "clip";
      outer.style.minHeight = "";
      started.onfinish = () => {
        move = null;
        outer.style.overflowY = "";
        outer.style.minHeight = following.current ? kept : "";
      };
    });
    observer.observe(inner);
    return () => {
      observer.disconnect();
      move?.cancel();
      outer.style.overflowY = "";
      outer.style.minHeight = "";
    };
  }, []);

  const shownStep = useRef(step);
  useLayoutEffect(() => {
    const outer = box.current;
    if (outer === null || step === undefined || step === shownStep.current) return;
    shownStep.current = step;
    following.current = true;
    outer.style.minHeight = `${known.current ?? 0}px`;
    const release = setTimeout(() => {
      following.current = false;
      outer.style.minHeight = "";
    }, STEP_MS);
    return () => clearTimeout(release);
  }, [step]);

  return (
    <div ref={box}>
      <div ref={content}>{children}</div>
    </div>
  );
}
