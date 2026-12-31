import { useInView, useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useState } from "react";

/**
 * Les instants où la scène change, depuis son arrivée à l'écran : elle finit sur ce qu'elle montre. La plus longue met
 * plus d'une seconde à changer : le dernier lui laisse le temps de finir.
 */
const TURNS_MS = [400, 2000, 3600];

/**
 * Faux, vrai, faux, puis vrai pour de bon : une petite scène se joue deux fois à chaque arrivée à
 * l'écran, et s'arrête avant cinq secondes. Au-delà, ce qui bouge à côté d'un texte gêne sa lecture.
 */
export function useAlternation(ref: RefObject<HTMLElement | null>): boolean {
  const inView = useInView(ref, { margin: "-15% 0px -15% 0px" });
  const reduce = useReducedMotion() ?? false;
  const [turned, setTurned] = useState(false);
  useEffect(() => {
    if (!inView || reduce) return;
    const timers = TURNS_MS.map((at, index) => setTimeout(() => setTurned(index % 2 === 0), at));
    return () => timers.forEach(clearTimeout);
  }, [inView, reduce]);
  return turned;
}
