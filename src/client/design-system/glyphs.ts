/** Alphabet des liens et du texte chiffré affiché (base64url). */
export const CIPHER_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Caractères tirés au hasard, pour l'affichage seulement : rien n'est chiffré avec. */
export function randomGlyphs(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const byte of bytes) out += CIPHER_ALPHABET[byte & 63];
  return out;
}

/** Fractions tirées au hasard dans [0, 1[. */
export function randomFractions(count: number): Float64Array {
  const values = crypto.getRandomValues(new Uint32Array(count));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) out[i] = (values[i] ?? 0) / 0x1_0000_0000;
  return out;
}

/** Ce que le bruit laisse en place : les blancs, et les signes sans largeur qui isolent un passage écrit dans l'autre sens. */
export const UNSEEN = /[\s\u2068\u2069]/;

/** Le texte où chaque caractère visible est remplacé par un caractère au hasard. */
export function scramble(chars: readonly string[]): string {
  const noise = randomGlyphs(chars.length);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] ?? "";
    out += UNSEEN.test(char) ? char : (noise[i] ?? "");
  }
  return out;
}
