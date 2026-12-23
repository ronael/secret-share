/** Un titre plus bas que cette part de l'écran se remarque mal : on le remonte aussi. */
const IN_SIGHT = 0.6;

/** Le temps, large, qu'un écran en remplace un autre. Ensuite, la place de la page ne nous regarde plus. */
const WATCH_MS = 1000;

/** Autant d'images de suite au même endroit : la page ne défile pas, ou plus. */
const STILL = 3;

/** La personne reprend la page en main : on ne la lui dispute pas. */
const TAKEOVERS = ["wheel", "touchstart", "keydown"] as const;

/**
 * Ramène en haut de l'écran un élément qui en est sorti. C'est le navigateur qui défile : il
 * reste fluide quand la page est occupée ailleurs. Mais Safari abandonne en route si la page
 * raccourcit, ce qu'elle fait justement quand un écran en remplace un autre : tant que
 * l'élément manque et que plus rien ne bouge, on redemande. Rend de quoi y renoncer.
 */
export function bringIntoView(element: HTMLElement): (() => void) | undefined {
  const inSight = () => {
    const { top } = element.getBoundingClientRect();
    return top >= 0 && top <= window.innerHeight * IN_SIGHT;
  };
  if (inSight()) return undefined;
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  const scroll = () => element.scrollIntoView({ block: "start", behavior });

  const hands = new AbortController();
  let frame = 0;
  let started: number | undefined;
  let place = window.scrollY;
  let still = 0;
  const watch = (now: number) => {
    started ??= now;
    still = window.scrollY === place ? still + 1 : 0;
    place = window.scrollY;
    if (still >= STILL && !inSight()) {
      still = 0;
      scroll();
    }
    if (now - started < WATCH_MS) frame = requestAnimationFrame(watch);
    else hands.abort();
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    hands.abort();
  };
  for (const gesture of TAKEOVERS) window.addEventListener(gesture, stop, { passive: true, signal: hands.signal });
  scroll();
  frame = requestAnimationFrame(watch);
  return stop;
}
