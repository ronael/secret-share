import { type InputHTMLAttributes, type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

export interface Inspection {
  /** Le point regardé ; null quand on n'en regarde aucun. */
  readonly index: number | null;
  /** À poser sur la zone du graphique. */
  readonly plot: {
    readonly ref: RefObject<HTMLDivElement | null>;
    readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerLeave: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerCancel: () => void;
  };
  /** À poser sur un `<input>` caché : un vrai curseur, que le clavier et les lecteurs d'écran connaissent. */
  readonly slider: InputHTMLAttributes<HTMLInputElement>;
}

/**
 * Parcourir un graphique point par point : à la souris, du doigt, ou aux flèches du clavier.
 * `count` points de même largeur se partagent la zone. Au doigt, le point reste montré une fois
 * le doigt levé : on peut alors le lire.
 */
export function useInspect(count: number, describe: (index: number) => string): Inspection {
  const ref = useRef<HTMLDivElement>(null);
  const [chosen, setIndex] = useState<number | null>(null);
  const index = chosen !== null && chosen < count ? chosen : null;
  const looking = index !== null;

  useEffect(() => {
    if (!looking) return;
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Node) || ref.current?.contains(event.target) !== true) setIndex(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [looking]);

  function follow(event: PointerEvent<HTMLDivElement>): void {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const place = Math.floor(((event.clientX - left) / width) * count);
    setIndex(Math.min(Math.max(place, 0), count - 1));
  }

  const value = index ?? count - 1;
  return {
    index,
    plot: {
      ref,
      onPointerMove: follow,
      onPointerDown: follow,
      onPointerLeave: (event) => {
        if (event.pointerType === "mouse") setIndex(null);
      },
      // Le doigt faisait défiler la page : il ne regardait pas ce point.
      onPointerCancel: () => setIndex(null),
    },
    slider: {
      type: "range",
      min: 0,
      max: count - 1,
      step: 1,
      value,
      "aria-valuetext": describe(value),
      onChange: (event) => setIndex(Number(event.target.value)),
      onFocus: () => setIndex((current) => current ?? count - 1),
      onBlur: () => setIndex(null),
      onKeyDown: (event) => {
        if (event.key === "Escape") setIndex(null);
      },
    },
  };
}
