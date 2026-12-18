import { useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { cn } from "../../../design-system/cn";
import { randomFractions } from "../../../design-system/glyphs";

/** Assez pour remplir le cadre ; la suite n'est pas affichée. */
const SHOWN_CHARS = 640;
const SWEEP_MS = 280;

/**
 * Un texte chiffré qui en remplace un autre : chaque caractère bascule à son
 * tour, de gauche à droite, pour qu'on voie que tout a changé.
 */
export function CipherStream({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef("");
  const reduce = useReducedMotion() ?? false;

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const next = text.slice(0, SHOWN_CHARS);
    const previous = shown.current;
    shown.current = next;
    if (reduce || previous === "") {
      element.textContent = next;
      return;
    }
    const jitter = randomFractions(next.length);
    const turnAt = Array.from(next, (_, i) => (i / next.length) * SWEEP_MS * 0.75 + (jitter[i] ?? 0) * SWEEP_MS * 0.25);
    const start = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const elapsed = now - start;
      if (elapsed >= SWEEP_MS) {
        element.textContent = next;
        return;
      }
      let out = "";
      for (let i = 0; i < next.length; i++) out += elapsed >= (turnAt[i] ?? 0) ? next[i] : (previous[i] ?? next[i]);
      element.textContent = out;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [text, reduce]);

  return <span ref={ref} aria-hidden="true" className={cn("block break-all font-mono", className)} />;
}
