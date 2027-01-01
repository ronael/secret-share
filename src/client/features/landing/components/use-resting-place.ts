import { type RefObject, useLayoutEffect } from "react";

/**
 * De quoi poser un bloc à mi-hauteur de ses voisins : `--to-middle`, de combien le descendre, et `--rest-height`, sa propre
 * hauteur. Les deux se mesurent à l'arrivée, puis quand les voisins changent de taille, jamais quand c'est lui : centré par
 * la mise en page, il le serait de nouveau à chaque fois. Le champ remonterait à chaque ligne écrite, et l'interrupteur
 * qu'on vient de toucher quitterait la souris.
 *
 * Les voisins ne doivent donc pas s'étirer avec lui.
 */
export function useRestingPlace(block: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = block.current;
    if (element === null) return;
    const neighbours = [...(element.parentElement?.children ?? [])].filter((child): child is HTMLElement => child instanceof HTMLElement && child !== element);
    const measure = () => {
      const top = Math.min(...neighbours.map(({ offsetTop }) => offsetTop));
      const bottom = Math.max(...neighbours.map(({ offsetTop, offsetHeight }) => offsetTop + offsetHeight));
      const { offsetHeight: height, style } = element;
      style.setProperty("--to-middle", `${(bottom - top - height) / 2}px`);
      style.setProperty("--rest-height", `${height}px`);
    };
    // Avant la première image : l'observateur ne préviendrait qu'après la mise en page, et le bloc sauterait à sa place.
    measure();
    const observer = new ResizeObserver(measure);
    for (const neighbour of neighbours) observer.observe(neighbour);
    return () => observer.disconnect();
  }, [block]);
}
