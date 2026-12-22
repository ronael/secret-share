/** Alphabet des liens et du texte chiffré affiché (base64url). */
export const CIPHER_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Caractères tirés au hasard, pour l'affichage seulement : rien n'est chiffré avec. */
export function randomGlyphs(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const byte of bytes) out += CIPHER_ALPHABET[byte & 63];
  return out;
}

/**
 * Entiers tirés au hasard dans [0, max[, pour choisir des positions. Sans biais : un tirage
 * au-delà du dernier multiple de max est rejeté, sinon les plus petits indices sortiraient
 * un peu plus souvent que les autres.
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

/** Fractions tirées au hasard dans [0, 1[. */
export function randomFractions(count: number): Float64Array {
  const values = crypto.getRandomValues(new Uint32Array(count));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) out[i] = (values[i] ?? 0) / 0x1_0000_0000;
  return out;
}

const SPACE = /\s/;

/** Le texte où chaque caractère visible est remplacé par un caractère au hasard (les blancs restent). */
export function scramble(chars: readonly string[]): string {
  const noise = randomGlyphs(chars.length);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] ?? "";
    out += SPACE.test(char) ? char : (noise[i] ?? "");
  }
  return out;
}
