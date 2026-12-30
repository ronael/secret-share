/** Ce qu'un appareil note de chaque photo (EXIF), rangé en petits répertoires comme dans un fichier TIFF. */
import type { Bytes } from "../../../../crypto";
import { lettersOf, startsWith } from "./photo-file";
import type { Clue } from "./stripped";

/** Devant le répertoire, dans un JPEG toujours, ailleurs parfois. */
export const EXIF_PREFIX = "Exif\0\0";

const ORIENTATION = 0x0112;
const EXIF_DIRECTORY = 0x8769;
const GPS_DIRECTORY = 0x8825;

/** Une entrée : son numéro, son type, son nombre, puis sa valeur ou l'endroit où elle se trouve. */
const ENTRY_BYTES = 12;
const VALUE_AT = 8;

export interface ExifFacts {
  /** De 1 à 8 ; 1 quand rien ne le dit. */
  readonly orientation: number;
  readonly clues: readonly Clue[];
}

const NOTHING: ExifFacts = { orientation: 1, clues: [] };

export function readExif(content: Bytes): ExifFacts {
  const tiff = startsWith(content, EXIF_PREFIX) ? content.subarray(EXIF_PREFIX.length) : content;
  const order = lettersOf(tiff.subarray(0, 4));
  if (order !== "MM\0*" && order !== "II*\0") return NOTHING;
  const little = order.startsWith("I");
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (at: number) => (at + 2 <= view.byteLength ? view.getUint16(at, little) : 0);
  const u32 = (at: number) => (at + 4 <= view.byteLength ? view.getUint32(at, little) : 0);

  /** Chaque numéro du répertoire, et où se lit sa valeur. */
  const directory = (at: number): ReadonlyMap<number, number> => {
    const entries = new Map<number, number>();
    if (at < VALUE_AT) return entries;
    const last = Math.min(at + 2 + u16(at) * ENTRY_BYTES, view.byteLength);
    for (let entry = at + 2; entry + ENTRY_BYTES <= last; entry += ENTRY_BYTES) entries.set(u16(entry), entry + VALUE_AT);
    return entries;
  };
  const main = directory(u32(4));
  const under = (tag: number) => directory(u32(main.get(tag) ?? view.byteLength));
  const shot = under(EXIF_DIRECTORY);
  const gps = under(GPS_DIRECTORY);

  const clues: Clue[] = [];
  // Latitude, longitude.
  if (gps.has(0x0002) || gps.has(0x0004)) clues.push("place");
  // Date du fichier, de la prise de vue, de la numérisation, du satellite.
  if (main.has(0x0132) || shot.has(0x9003) || shot.has(0x9004) || gps.has(0x001d)) clues.push("date");
  // Marque, modèle, numéro de série du boîtier, objectif.
  if (main.has(0x010f) || main.has(0x0110) || shot.has(0xa431) || shot.has(0xa434)) clues.push("device");
  const orientation = u16(main.get(ORIENTATION) ?? view.byteLength);
  return { orientation: orientation >= 1 && orientation <= 8 ? orientation : 1, clues };
}

/** Le même répertoire, réduit à une seule entrée : le sens de l'image. Sans lui, elle arriverait couchée. */
export function orientationOnly(orientation: number): Bytes {
  const tiff = new Uint8Array(26);
  const view = new DataView(tiff.buffer);
  tiff.set([0x4d, 0x4d, 0, 0x2a]);
  view.setUint32(4, 8); // le répertoire suit
  view.setUint16(8, 1); // une entrée
  view.setUint16(10, ORIENTATION);
  view.setUint16(12, 3); // un nombre sur deux octets
  view.setUint32(14, 1); // un seul
  view.setUint16(18, orientation);
  return tiff;
}
