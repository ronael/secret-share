import type { Bytes } from "../../../../crypto";
import { readSlice } from "../read-file";

/** Lu à la fois : une photo, même très lourde, n'entre jamais entière en mémoire. */
export const WINDOW_BYTES = 256 * 1024;

/** Le fichier n'a pas la forme attendue : on ne saurait pas dire ce qu'il en resterait, une fois nettoyé. */
export class UnreadablePhotoError extends Error {
  constructor() {
    super("Photo dont la forme n'est pas connue");
    this.name = "UnreadablePhotoError";
  }
}

/** Un recadrage n'a fait que cacher une partie de l'image : le fichier la contient encore. */
export class HiddenPartError extends UnreadablePhotoError {}

/** Une photo choisie, lue par fenêtres. */
export class PhotoFile {
  private window: Bytes = new Uint8Array();
  private start = 0;

  constructor(private readonly file: File) {}

  get size(): number {
    return this.file.size;
  }

  /** `length` octets à partir de `start`, tous là : une photo coupée ne se nettoie pas. */
  async bytes(start: number, length: number): Promise<Bytes> {
    const end = start + length;
    if (end > this.size) throw new UnreadablePhotoError();
    if (start < this.start || end > this.start + this.window.length) {
      this.window = await readSlice(this.file, start, Math.min(this.size, Math.max(end, start + WINDOW_BYTES)));
      this.start = start;
    }
    return this.window.subarray(start - this.start, end - this.start);
  }
}

const LATIN1 = new TextDecoder("latin1");

/** Des octets lus comme un texte, une lettre chacun : de quoi reconnaître le nom d'un morceau. */
export const lettersOf = (bytes: Uint8Array): string => LATIN1.decode(bytes);

export const startsWith = (bytes: Uint8Array, letters: string): boolean => lettersOf(bytes.subarray(0, letters.length)) === letters;
