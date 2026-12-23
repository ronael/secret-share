/** Sélectionne tout le texte d'un élément : il reste à le copier à la main quand le presse-papiers refuse. */
export function selectText(element: HTMLElement | null): void {
  if (element !== null) window.getSelection()?.selectAllChildren(element);
}
