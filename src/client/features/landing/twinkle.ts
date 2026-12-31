/**
 * Le scintillement du fond de l'accueil. Au-delà de cinq secondes, ce qui bouge tout seul gêne la lecture : il s'arrête
 * assez tôt pour que ses dernières lueurs, qui mettent une seconde à s'éteindre, finissent avant.
 */
export const TWINKLE_MS = 3600;
/** Un caractère qui change tout seul s'éclaire à peine. */
export const TWINKLE_GLOW = 0.09;

/**
 * Ce qui reste d'une lueur, `elapsed` millisecondes plus tard. L'heure en décide, jamais le nombre d'images : un vieux
 * téléphone en peint bien moins, et son fond bougerait deux fois plus longtemps.
 */
export function fade(glow: number, elapsed: number): number {
  const left = glow * Math.exp(-elapsed / 316);
  return left < 0.004 ? 0 : left;
}
