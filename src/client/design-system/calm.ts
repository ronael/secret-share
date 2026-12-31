/** Ce qui bouge tout seul s'arrête avant cinq secondes : au-delà, on ne peut plus lire à côté. */
const CALM_MS = 4500;

/**
 * Dit, à chaque pas d'un mouvement, si son temps est passé. Celui où on ne le voit pas ne compte pas. L'heure en
 * décide, jamais le nombre de pas : un vieux téléphone en fait bien moins, et bougerait plus longtemps.
 */
export function calmAfter(start: number): (now: number, seen: boolean) => boolean {
  let last = start;
  let moved = 0;
  return (now, seen) => {
    if (seen) moved += now - last;
    last = now;
    return moved > CALM_MS;
  };
}
