/** Abîme une entrée valide, comme un copier-coller malheureux, une coupure, ou quelqu'un de curieux. */
import type { Dice } from "./dice";

const ORDINARY = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.=+/#";
/** Ce qui ne se voit pas ou ressemble à autre chose : espaces sans largeur, tirets, points et lettres d'ailleurs, moitié d'émoji. */
const STRANGE = ["\u200b", "\ufeff", "\u00ad", "\u00a0", "\u2011", "\u2013", "\u2024", "\u0430", "\u0301", "\ud83d", "\u0000", "\n", " ", "%2E"];

/** Une tranche [début, fin) de l'original, sur des multiples de `unit`. */
type Piece = readonly [start: number, end: number];

/** L'original en désordre : une partie en moins, en double ou à une autre place, ou la fin coupée. */
function rearranged(dice: Dice, length: number, unit: number): Piece[] {
  const units = Math.floor(length / unit);
  const [start = 0, middle = 0, end = 0] = [dice.below(units + 1), dice.below(units + 1), dice.below(units + 1)].toSorted((left, right) => left - right).map((position) => position * unit);
  return dice.pick<Piece[]>([
    [[0, start]],
    [[0, start], [end, length]],
    [[0, end], [start, length]],
    [[0, start], [middle, end], [start, middle], [end, length]],
  ]);
}

/** Un autre caractère à la place de celui-ci : un bit de différence, l'autre casse, sa version pleine chasse, ou n'importe lequel. */
function otherCharacter(dice: Dice, character: string): string {
  const code = character.charCodeAt(0);
  const swapped = character === character.toLowerCase() ? character.toUpperCase() : character.toLowerCase();
  return dice.pick([String.fromCharCode(code ^ (1 << dice.below(16))), swapped, String.fromCharCode(code + 0xfee0), dice.pick([...ORDINARY]), dice.pick(STRANGE)]);
}

function editedText(dice: Dice, text: string): string {
  const at = dice.below(text.length + 1);
  // Une taille extrême de temps en temps : vide, ou trop longue pour n'importe quel lecteur.
  if (dice.oneIn(30)) return dice.oneIn(2) ? "" : text.repeat(1 + Math.ceil(300_000 / (text.length + 1)));
  if (dice.oneIn(3)) return rearranged(dice, text.length, 1).map(([start, end]) => text.slice(start, end)).join("");
  if (dice.oneIn(3)) return text.slice(0, at) + dice.pick([...STRANGE, ...ORDINARY]) + text.slice(at);
  return text.slice(0, at) + (at < text.length ? otherCharacter(dice, text.charAt(at)) : "") + text.slice(at + 1);
}

/** Ce texte, abîmé à un, deux ou trois endroits : jamais le même. */
export function damagedText(dice: Dice, text: string): string {
  let damaged = text;
  for (let left = 1 + dice.below(3); left > 0 || damaged === text; left--) damaged = editedText(dice, damaged);
  return damaged;
}

export function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

const same = (left: Uint8Array, right: Uint8Array) => left.length === right.length && left.every((byte, index) => byte === right[index]);

/** Ces octets, abîmés : un bit changé, ou des tranches coupées, doublées ou déplacées, sur des multiples de `unit`. Jamais les mêmes. */
export function damagedBytes(dice: Dice, bytes: Uint8Array, unit = 1): Uint8Array<ArrayBuffer> {
  for (;;) {
    const damaged = dice.oneIn(2) ? bytes.slice() : joined(rearranged(dice, bytes.length, unit).map(([start, end]) => bytes.subarray(start, end)));
    if (damaged.length > 0 && dice.oneIn(2)) {
      const at = dice.below(damaged.length);
      damaged[at] = (damaged[at] ?? 0) ^ (1 << dice.below(8));
    }
    if (!same(damaged, bytes)) return damaged as Uint8Array<ArrayBuffer>;
  }
}
