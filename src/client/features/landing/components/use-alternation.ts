import { useInView, useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useState } from "react";

const FIRST_MS = 500;
const EACH_MS = 3600;

/** Faux, puis vrai, puis faux… tant que l'élément est à l'écran. Une petite scène en boucle n'a pas besoin de plus. */
export function useAlternation(ref: RefObject<HTMLElement | null>): boolean {
  const inView = useInView(ref, { margin: "-15% 0px -15% 0px" });
  const reduce = useReducedMotion() ?? false;
  const [turned, setTurned] = useState(false);
  useEffect(() => {
    if (!inView || reduce) return;
    const first = setTimeout(() => setTurned(true), FIRST_MS);
    const timer = setInterval(() => setTurned((value) => !value), EACH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [inView, reduce]);
  return turned;
}
