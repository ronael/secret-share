/** Le temps, large, qu'un clavier met à monter. Ensuite, la place de la page ne nous regarde plus. */
const WATCH_MS = 1000;

/**
 * Donne le focus à un champ qui se déplie, et le garde au-dessus du clavier d'un téléphone. Safari
 * remonte de lui-même le champ qu'on touche, mais pas celui qui était encore replié en recevant
 * le focus : il restait derrière le clavier jusqu'à la première lettre.
 */
export function focusAboveKeyboard(field: HTMLElement | null): void {
  field?.focus();
  const seen = window.visualViewport;
  if (field === null || seen === null) return;
  const raise = () => {
    const { top, bottom } = field.getBoundingClientRect();
    // Où commence ce qu'on voit, là où le navigateur a son zéro : Safari le met en haut de l'écran, les autres en haut de la page affichée.
    const from = seen.pageTop - window.scrollY;
    if (top >= from && bottom <= from + seen.height) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    field.scrollIntoView({ block: "center", behavior });
  };
  raise();
  const watch = new AbortController();
  seen.addEventListener("resize", raise, { signal: watch.signal });
  setTimeout(() => watch.abort(), WATCH_MS);
}
