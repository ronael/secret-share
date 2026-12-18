/**
 * Enchaînements d'écrans. Une sortie va toujours jusqu'à la transparence totale,
 * sur une courbe symétrique, avant que l'élément soit retiré ; l'entrée se fait
 * par transition (@starting-style en CSS), jamais par une coupure.
 */

/** Durée maximale attendue d'une transition de sortie, au-delà de laquelle on n'attend plus. */
const EXIT_TIMEOUT_MS = 400;

function waitForExit(element: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      element.removeEventListener("transitionend", onEnd);
      resolve();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target === element && event.propertyName === "opacity") done();
    };
    const timer = setTimeout(done, EXIT_TIMEOUT_MS);
    element.addEventListener("transitionend", onEnd);
  });
}

/** Remplace le contenu d'un conteneur : fondu de sortie complet, puis entrée. */
export async function swap(container: HTMLElement, next: HTMLElement): Promise<void> {
  const current = container.firstElementChild;
  if (current instanceof HTMLElement && current !== next) {
    current.classList.add("is-leaving");
    current.setAttribute("inert", "");
    await waitForExit(current);
  }
  container.replaceChildren(next);
}
