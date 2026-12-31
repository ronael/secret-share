/**
 * Une photo dit souvent plus que ce qu'elle montre : où et quand elle a été prise, avec quel appareil, et ce
 * qu'une application y a laissé. On la lit ici, dans la page, pour savoir ce qu'elle dit et ce qu'il en reste
 * une fois tout cela retiré. L'image, elle, ne change pas d'un octet.
 *
 * On ne retient que ce qui dessine l'image, au lieu de chercher ce qui serait gênant : un morceau que personne
 * ne connaissait ici s'en va aussi. Et une photo qu'on ne sait pas lire est dite telle, jamais supposée propre.
 */
import type { Bytes } from "../../../../crypto";
import { firstSum } from "../checksum";
import { FileChangedError, readSlice } from "../read-file";
import { isHeif, readHeif } from "./heif";
import { readJpeg } from "./jpeg";
import { HiddenPartError, PhotoFile, startsWith } from "./photo-file";
import { isPng, readPng } from "./png";
import type { Clue, Piece, Stripped } from "./stripped";
import { readWebp } from "./webp";

export type { Clue } from "./stripped";

/** Assez pour reconnaître une photo, quel que soit son nom. */
const START_BYTES = 256;

/** Des caméras filment en JPEG mis bout à bout : la vidéo commence comme une photo, et l'on n'en garderait que la première image. */
const isVideo = ({ name, type }: File): boolean => type.startsWith("video/") || /\.mjpe?g$/i.test(name);

export interface PhotoReading {
  /** Ce qu'elle dit sans le montrer ; rien, si l'image est seule dans son fichier, ou si l'on n'a pas su la lire. */
  readonly clues: ReadonlySet<Clue>;
  /** La même, sans rien de tout cela : le fichier lui-même s'il n'y avait rien à retirer. Null : on n'a pas su la lire. */
  readonly cleaned: Blob | null;
  /** On n'a pas voulu la nettoyer : un recadrage n'a fait que cacher une partie de l'image, qui partirait avec elle. */
  readonly hidesPart: boolean;
  /** De quoi la redessiner : l'image telle que l'appareil l'a écrite, et comment la tourner (de 1 à 8) pour la voir droite. */
  readonly image: Blob;
  readonly orientation: number;
}

function readerFor(start: Bytes): ((photo: PhotoFile) => Promise<Stripped>) | null {
  if (startsWith(start, "\xff\xd8\xff")) return readJpeg;
  if (isPng(start)) return readPng;
  if (startsWith(start, "RIFF") && startsWith(start.subarray(8), "WEBP")) return readWebp;
  return isHeif(start) ? readHeif : null;
}

/** Les morceaux gardés, réunis en un fichier ; les bouts qui se suivent n'en font qu'un. */
async function assembled(file: File, pieces: readonly Piece[]): Promise<Blob> {
  const parts: Piece[] = [];
  for (const piece of pieces) {
    const last = parts.at(-1);
    if ("from" in piece && last !== undefined && "from" in last && last.to === piece.from) parts.splice(-1, 1, { from: last.from, to: piece.to });
    else parts.push(piece);
  }
  const [only] = parts;
  if (parts.length === 1 && only !== undefined && "from" in only && only.from === 0 && only.to === file.size) return file;
  const whole = new Blob(parts.map((part) => ("from" in part ? file.slice(part.from, part.to) : part)));
  // Firefox reconnaît une image à son tout premier morceau, et celui d'un JPEG ne pèse parfois que deux octets.
  return new Blob([await whole.slice(0, START_BYTES).arrayBuffer(), whole.slice(START_BYTES)]);
}

async function read(file: File): Promise<PhotoReading | null> {
  if (isVideo(file)) return null;
  const reader = readerFor(await readSlice(file, 0, Math.min(START_BYTES, file.size)));
  if (reader === null) return null;
  // S'il change après cette somme, rien de ce qu'on va y lire ne vaudra plus, et il ne partira pas. On le relit donc depuis son début.
  await firstSum(file);
  try {
    const stripped = await reader(new PhotoFile(file));
    const cleaned = await assembled(file, stripped.pieces(true));
    const clues = new Set(stripped.clues);
    if (cleaned !== file) clues.add("other");
    return { clues, cleaned, hidesPart: false, image: await assembled(file, stripped.pieces(false)), orientation: stripped.orientation };
  } catch (error) {
    if (error instanceof FileChangedError) throw error;
    // Disparue pendant qu'on en réunissait les morceaux : le navigateur le dit à sa façon.
    if (error instanceof DOMException) throw new FileChangedError(file);
    // Abîmée, ou d'une forme qu'on ne suit pas. Quoi qu'il soit arrivé en la lisant, elle ne passe pas pour propre.
    return { clues: new Set(), cleaned: null, hidesPart: error instanceof HiddenPartError, image: file, orientation: 1 };
  }
}

const readings = new WeakMap<File, Promise<PhotoReading | null>>();

/** Lit une photo, une seule fois ; null si le fichier n'en est pas une. */
export function readPhoto(file: File): Promise<PhotoReading | null> {
  const reading = readings.get(file) ?? read(file);
  readings.set(file, reading);
  return reading;
}
