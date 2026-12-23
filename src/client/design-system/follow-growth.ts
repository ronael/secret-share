/** Le temps, large, que dure un changement de hauteur. */
const WATCH_MS = 600;

/**
 * Garde un bloc à l'écran pendant qu'il s'agrandit : la page défile avec lui, au lieu de laisser
 * son bouton, tout en bas, passer sous le bord. S'il ne grandit pas, rien ne bouge.
 */
export function followGrowth(element: HTMLElement): void {
  let known = element.offsetHeight;
  const observer = new ResizeObserver(() => {
    const height = element.offsetHeight;
    if (height > known) element.scrollIntoView({ block: "nearest" });
    known = height;
  });
  observer.observe(element);
  setTimeout(() => observer.disconnect(), WATCH_MS);
}
