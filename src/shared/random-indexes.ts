/**
 * Entiers tirés au hasard dans [0, max[, par WebCrypto. Sans biais : un tirage au-delà du
 * dernier multiple de max est rejeté, sinon les plus petits indices sortiraient un peu plus
 * souvent que les autres. Sert au décor comme aux phrases de passe proposées.
 */
export function randomIndexes(count: number, max: number): Uint32Array {
  const out = new Uint32Array(count);
  if (max < 1) return out;
  const limit = 2 ** 32 - (2 ** 32 % max);
  let filled = 0;
  while (filled < count) {
    for (const value of crypto.getRandomValues(new Uint32Array(count - filled))) {
      if (value < limit) {
        out[filled] = value % max;
        filled++;
      }
    }
  }
  return out;
}
