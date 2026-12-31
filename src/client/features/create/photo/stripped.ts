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
  /** Ce qu'on garde, dans l'ordre. Sans `notes`, il ne reste rien non plus de celles de l'appareil, pas même le sens de l'image. */
  pieces(notes: boolean): readonly Piece[];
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
  /** Les morceaux qui disent une taille d'impression, et de quoi les remplacer si c'est un appareil photo qui l'a choisie. */
  private readonly sizes = new Map<number, Piece>();
  private camera = false;
  /** Ce qu'on garde des notes de l'appareil reste à sa place parmi les autres morceaux. */
  private notes: { readonly index: number; readonly piece: Piece } | null = null;
  private noted = false;

  /** Rend la place du morceau, de quoi le remplacer ensuite. */
  keep(piece: Piece): number {
    return this.kept.push(piece) - 1;
  }

  replace(index: number, piece: Piece): void {
    this.kept[index] = piece;
  }

  keepSize(piece: Piece, otherwise: Piece): void {
    this.sizes.set(this.keep(piece), otherwise);
  }

  learn(clues: readonly Clue[]): void {
    for (const clue of clues) this.clues.add(clue);
  }

  /** Des notes, et ce qu'on en garde. Les premières comptent seules, même muettes : ce sont elles que suivent les navigateurs. */
  note({ orientation, camera }: { readonly orientation: number; readonly camera: boolean }, piece: Piece | null): void {
    this.camera ||= camera;
    if (this.noted) return;
    this.noted = true;
    this.orientation = orientation;
    if (piece !== null) this.notes = { index: this.kept.length, piece };
  }

  get hasNotes(): boolean {
    return this.notes !== null;
  }

  pieces(notes: boolean): readonly Piece[] {
    const kept = this.kept.map((piece, index) => (this.camera ? (this.sizes.get(index) ?? piece) : piece));
    return notes && this.notes !== null ? kept.toSpliced(this.notes.index, 0, this.notes.piece) : kept;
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
