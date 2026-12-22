/**
 * Le texte sans les caractères de la fin qui passent le test. Une boucle et non une
 * expression régulière : `/\.+$/` repart de chaque position de la chaîne, et un nom fait de
 * milliers de points suffirait à figer la page de celui qui le reçoit.
 */
export function trimEndWhere(text: string, drop: (character: string) => boolean): string {
  let end = text.length;
  while (end > 0 && drop(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}
