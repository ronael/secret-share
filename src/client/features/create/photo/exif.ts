/** Ce qu'un appareil note de chaque photo (EXIF), rangé en petits répertoires comme dans un fichier TIFF. */
import type { Bytes } from "../../../../crypto";
import { lettersOf, startsWith } from "./photo-file";
import type { Clue } from "./stripped";

/** Devant le répertoire, dans un JPEG toujours, ailleurs parfois. */
export const EXIF_PREFIX = "Exif\0\0";

const ORIENTATION = 0x0112;
/** La taille d'impression : combien de points en largeur, combien en hauteur, et dans quelle unité. */
const ACROSS = 0x011a;
const DOWN = 0x011b;
const UNIT = 0x0128;
const EXIF_DIRECTORY = 0x8769;
const EXPOSURE = 0x829a;
const GPS_DIRECTORY = 0x8825;

/** Une entrée : son numéro, son type, son nombre, puis sa valeur ou l'endroit où elle se trouve. */
const ENTRY_BYTES = 12;
const VALUE_AT = 8;
/** Deux de ses types : un nombre sur deux octets, et une fraction. */
const SHORT = 3;
const FRACTION = 5;

const INCH = 2;
const CENTIMETER = 3;
const PER_INCH: ReadonlyMap<number, number> = new Map([[INCH, 1], [CENTIMETER, 2.54]]);
/** Celle que supposent les lecteurs quand une image ne dit rien, et qu'écrivent les téléphones. */
const USUAL_DENSITY = 72;

/** Ce qui sert encore une fois l'image seule : comment la tourner, et à quelle taille l'imprimer. */
export interface Measures {
  /** De 1 à 8 ; 1 quand rien ne le dit. */
  readonly orientation: number;
  /** Combien de points par pouce, en largeur puis en hauteur ; null quand rien d'utile ne le dit. */
  readonly density: readonly [across: number, down: number] | null;
}

export interface ExifFacts extends Measures {
  readonly clues: readonly Clue[];
}

const NOTHING: ExifFacts = { orientation: 1, density: null, clues: [] };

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

  const unit = main.get(UNIT);
  /** Toujours en pouces, et sans virgule : le détail dirait quel logiciel l'a écrite. */
  const perInch = (tag: number) => {
    const at = main.get(tag);
    if (at === undefined || u16(at - VALUE_AT + 2) !== FRACTION) return 0;
    const value = u32(at);
    return Math.round((u32(value) / u32(value + 4)) * (PER_INCH.get(unit === undefined ? INCH : u16(unit)) ?? 0));
  };
  const density = [perInch(ACROSS), perInch(DOWN)] as const;
  // Un temps de pose ne vient que d'un appareil photo : ces nombres n'y mesurent rien, et trahissent sa marque.
  const useful = !shot.has(EXPOSURE) && density.every((value) => value >= 1 && value <= 0xffff) && density.some((value) => value !== USUAL_DENSITY);
  return { orientation: orientation >= 1 && orientation <= 8 ? orientation : 1, density: useful ? density : null, clues };
}

const twoBytes = (value: number) => [value >>> 8, value & 0xff];
const fourBytes = (value: number) => [...twoBytes(value >>> 16), ...twoBytes(value & 0xffff)];
const entry = (tag: number, type: number, value: readonly number[]) => [...twoBytes(tag), ...twoBytes(type), ...fourBytes(1), ...value];

/** Le même répertoire, réduit à ces mesures : sans elles, une photo arriverait couchée, et un scan d'une page A4 s'annoncerait large de 87 centimètres. */
export function measuresOnly({ orientation, density }: Measures): Bytes {
  const entries = [entry(ORIENTATION, SHORT, [...twoBytes(orientation), 0, 0])];
  // Les fractions suivent les quatre entrées.
  const after = VALUE_AT + 2 + 4 * ENTRY_BYTES + 4;
  if (density !== null) entries.push(entry(ACROSS, FRACTION, fourBytes(after)), entry(DOWN, FRACTION, fourBytes(after + 8)), entry(UNIT, SHORT, [...twoBytes(INCH), 0, 0]));
  const fractions = density?.flatMap((value) => [...fourBytes(value), ...fourBytes(1)]) ?? [];
  return Uint8Array.from([0x4d, 0x4d, 0, 0x2a, ...fourBytes(VALUE_AT), ...twoBytes(entries.length), ...entries.flat(), ...fourBytes(0), ...fractions]);
}

/** Ce qu'on garde des notes de l'appareil ; null, comme pour presque toutes les photos déjà droites, quand rien n'y sert. */
export function notesLeft(measures: Measures): Bytes | null {
  return measures.orientation === 1 && measures.density === null ? null : measuresOnly(measures);
}
