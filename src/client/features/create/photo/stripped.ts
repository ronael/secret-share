/** Ce qu'on retient d'une photo : ce qu'elle disait sans le montrer, et les morceaux qui dessinent son image. */
import type { Bytes } from "../../../../crypto";
import { lettersOf } from "./photo-file";

/** « video » : celle d'une photo animée. « other » : tout ce qui accompagne l'image, et dont on ne fait pas le détail. */
export type Clue = "place" | "date" | "device" | "video" | "other";

/** Un bout du fichier choisi, tel quel, ou des octets écrits ici. */
export type Piece = { readonly from: number; readonly to: number } | Bytes;

export interface Stripped {
  readonly clues: ReadonlySet<Clue>;
  /** De 1 à 8 : comment tourner l'image pour la voir droite. 1 : elle l'est déjà. */
  readonly orientation: number;
  /** Ce qu'on garde, dans l'ordre. Sans `side`, il ne reste rien non plus qui dise le sens de l'image. */
  pieces(side: boolean): readonly Piece[];
}

export const sameBytes = (one: Uint8Array, other: Uint8Array): boolean => one.length === other.length && one.every((byte, index) => byte === other[index]);

/** Un morceau réécrit ; s'il n'a pas changé, c'est le fichier lui-même qu'on garde. */
export function rewritten(from: number, original: Uint8Array, bytes: Bytes): Piece {
  return sameBytes(original, bytes) ? { from, to: from + original.length } : bytes;
}

/** Se remplit au fil de la lecture d'une photo. */
export class Keeping implements Stripped {
  readonly clues = new Set<Clue>();
  orientation = 1;
  private readonly kept: Piece[] = [];
  /** Ce qui dit le sens de l'image reste à sa place parmi les autres morceaux. */
  private side: { readonly index: number; readonly piece: Piece } | null = null;
  private turned = false;

  /** Rend la place du morceau, de quoi le remplacer ensuite. */
  keep(piece: Piece): number {
    return this.kept.push(piece) - 1;
  }

  replace(index: number, piece: Piece): void {
    this.kept[index] = piece;
  }

  learn(clues: readonly Clue[]): void {
    for (const clue of clues) this.clues.add(clue);
  }

  /** Des notes, et le sens qu'elles disent. Les premières comptent seules, même muettes : ce sont elles que suivent les navigateurs. */
  turn(orientation: number, piece: Piece): void {
    if (this.turned) return;
    this.turned = true;
    this.orientation = orientation;
    if (orientation !== 1) this.side = { index: this.kept.length, piece };
  }

  pieces(side: boolean): readonly Piece[] {
    return side && this.side !== null ? this.kept.toSpliced(this.side.index, 0, this.side.piece) : this.kept;
  }
}

/** Ces mots, dans les textes que les applications joignent aux photos (XMP, légendes). */
const WORDS: readonly (readonly [Clue, RegExp])[] = [
  ["place", /GPSL(?:at|ong)itude|photoshop:City/],
  ["date", /(?:Create|Modify)Date|DateCreated|DateTimeOriginal|Creation Time/],
  ["device", /tiff:(?:Make|Model)|SerialNumber/],
];

export function cluesInText(bytes: Uint8Array): Clue[] {
  const text = lettersOf(bytes);
  return WORDS.filter(([, words]) => words.test(text)).map(([clue]) => clue);
}
