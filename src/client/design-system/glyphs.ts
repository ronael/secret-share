/** Alphabet des liens et du texte chiffré affiché (base64url). */
export const CIPHER_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Caractères tirés au hasard, pour l'affichage seulement : rien n'est chiffré avec. */
export function randomGlyphs(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const byte of bytes) out += CIPHER_ALPHABET[byte & 63];
  return out;
}

/** Entiers tirés au hasard dans [0, max[, pour choisir des positions. */
export function randomIndexes(count: number, max: number): Uint32Array {
  const values = crypto.getRandomValues(new Uint32Array(count));
  for (let i = 0; i < values.length; i++) values[i] = (values[i] ?? 0) % max;
  return values;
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
