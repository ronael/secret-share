/**
 * « rapport-final.pdf » → ["rapport-final", ".pdf"]. L'extension s'affiche à part
 * pour rester visible quand le nom est coupé : un nom rallongé d'espaces ne peut
 * pas cacher un « .exe » au bout.
 */
export function splitFileName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 && name.length - dot <= 10 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}
