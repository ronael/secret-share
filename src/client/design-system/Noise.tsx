import { useReducedMotion } from "motion/react";
import { type CSSProperties, useEffect, useRef } from "react";
import { cn } from "./cn";
import { randomIndexes } from "../../shared/random-indexes";
import { randomGlyphs } from "./glyphs";

export interface NoiseProps {
  /** Nombre de caractères affichés. */
  length?: number;
  /** calm : quelques caractères changent, puis plus rien ; busy : tout s'agite, tant qu'une opération est en cours. */
  activity?: "calm" | "busy";
  className?: string;
  style?: CSSProperties | undefined;
}

/** Ce qui bouge tout seul s'arrête avant cinq secondes : au-delà, on ne peut plus lire à côté. */
const CALM_MS = 4500;

/**
 * Ce que verrait quelqu'un sans la clé : des caractères sans suite, qui changent
 * lentement, puis se posent. Rien ne bouge hors de l'écran, ni quand le mouvement est réduit.
 */
export function Noise({ length = 900, activity = "calm", className, style }: NoiseProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion() ?? false;
  const text = useRef<string[]>([]);

  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (text.current.length !== length) {
      text.current = Array.from(randomGlyphs(length));
      element.textContent = text.current.join("");
    }
    if (reduce) return;

    let visible = true;
    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    });
    observer.observe(element);

    const busy = activity === "busy";
    const share = busy ? 0.14 : 0.018;
    let ticks = 0;
    const every = busy ? 55 : 150;
    const timer = setInterval(
      () => {
        if (!visible || document.hidden) return;
        ticks += 1;
        if (!busy && ticks * every > CALM_MS) {
          clearInterval(timer);
          return;
        }
        const count = Math.max(1, Math.round(length * share));
        const places = randomIndexes(count, length);
        const glyphs = randomGlyphs(count);
        for (let i = 0; i < count; i++) text.current[places[i] ?? 0] = glyphs[i] ?? "";
        element.textContent = text.current.join("");
      },
      every,
    );
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }, [length, activity, reduce]);

  return <span ref={ref} aria-hidden="true" style={style} className={cn("block break-all font-mono select-none", className)} />;
}
