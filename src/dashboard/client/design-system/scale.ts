/** Au plus tant de graduations au-dessus de zéro. */
const LINES = 4;

/**
 * Les graduations rondes d'une échelle qui monte jusqu'à `max` : 0, 20, 40 pour un maximum de 42.
 * La plus haute valeur garde ainsi toute la hauteur du graphique. `whole` : jamais de demi-unité.
 */
export function roundTicks(max: number, whole: boolean): readonly number[] {
  if (max <= 0) return [0];
  const rough = max / LINES;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power;
  const kept = whole ? Math.max(step, 1) : step;
  return Array.from({ length: Math.floor(max / kept) + 1 }, (_, index) => index * kept);
}
