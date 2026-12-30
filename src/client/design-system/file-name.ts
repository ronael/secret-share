/** De quoi montrer en entier la plus longue des extensions dangereuses, « searchconnector-ms ». Au-delà, c'est la fin d'une phrase. */
const EXTENSION_MAX_CHARS = 20;

/**
 * « rapport-final.pdf » → ["rapport-final", ".pdf"]. L'extension s'affiche à part
 * pour rester visible quand le nom est coupé : un nom rallongé d'espaces ne peut
 * pas cacher un « .exe » au bout.
 */
export function splitFileName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 && name.length - dot - 1 <= EXTENSION_MAX_CHARS ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}
