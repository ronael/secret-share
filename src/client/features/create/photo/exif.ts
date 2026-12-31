/** Ce qu'un appareil note de chaque photo (EXIF), rangé en petits répertoires comme dans un fichier TIFF. */
import type { Bytes } from "../../../../crypto";
import { lettersOf, startsWith } from "./photo-file";
import type { Clue } from "./stripped";

/** Devant le répertoire, dans un JPEG toujours, ailleurs parfois. */
export const EXIF_PREFIX = "Exif\0\0";
/** De vieux Kodak le finissent autrement que par un zéro : Chrome les suit quand même. */
export const isExif = (content: Uint8Array): boolean => startsWith(content, EXIF_PREFIX.slice(0, -1));

const ORIENTATION = 0x0112;
/** La taille d'impression : combien de points en largeur, combien en hauteur, et dans quelle unité. */
const ACROSS = 0x011a;
const DOWN = 0x011b;
const UNIT = 0x0128;
const EXIF_DIRECTORY = 0x8769;
const EXPOSURE = 0x829a;
const GPS_DIRECTORY = 0x8825;
/** Les couleurs : un nombre, et la règle que l'appareil suit pour ranger ses fichiers. */
const COLOR_SPACE = 0xa001;
const RULE_DIRECTORY = 0xa005;
const RULE = 0x0001;
/** Celles d'Adobe : « non calibré » et cette règle, ou, hors de la norme, ce seul nombre. */
const UNCALIBRATED = 0xffff;
const ADOBE_RULE = "R03\0";
const ADOBE_SPACE = 2;

/** Une entrée : son numéro, son type, son nombre, puis sa valeur ou l'endroit où elle se trouve. */
const ENTRY_BYTES = 12;
const VALUE_AT = 8;
/** Ses types : des lettres, un nombre sur deux octets ou sur quatre, et une fraction. */
const LETTERS = 2;
const SHORT = 3;
const LONG = 4;
const FRACTION = 5;

const INCH = 2;
const CENTIMETER = 3;
const PER_INCH: ReadonlyMap<number, number> = new Map([[INCH, 1], [CENTIMETER, 2.54]]);
/** Celle que supposent les lecteurs quand une image ne dit rien, et qu'écrivent les téléphones. */
const USUAL_DENSITY = 72;

/** Ce qui sert encore une fois l'image seule : comment la tourner, à quelle taille l'imprimer, et comment lire ses couleurs. */
export interface Measures {
  /** De 1 à 8 ; 1 quand rien ne le dit. */
  readonly orientation: number;
  /** Combien de points par pouce, en largeur puis en hauteur ; null quand rien d'utile ne le dit. */
  readonly density: readonly [across: number, down: number] | null;
  /** Des couleurs plus larges que d'ordinaire. Bien des appareils ne le disent qu'ici, sans joindre de profil. */
  readonly adobeRgb: boolean;
}

export interface ExifFacts extends Measures {
  readonly clues: readonly Clue[];
  /** Prise par un appareil photo : il met partout sa propre taille d'impression, qui n'y mesure rien et trahit sa marque. */
  readonly camera: boolean;
}

const NOTHING: ExifFacts = { orientation: 1, density: null, adobeRgb: false, clues: [], camera: false };

export function readExif(content: Bytes): ExifFacts {
  const tiff = isExif(content) ? content.subarray(EXIF_PREFIX.length) : content;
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
  const under = (entries: ReadonlyMap<number, number>, tag: number) => directory(u32(entries.get(tag) ?? view.byteLength));
  const shot = under(main, EXIF_DIRECTORY);
  const gps = under(main, GPS_DIRECTORY);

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
  // Un temps de pose ne vient que de là : un scanner n'en a pas.
  const camera = shot.has(EXPOSURE);
  const useful = !camera && density.every((value) => value >= 1 && value <= 0xffff) && density.some((value) => value !== USUAL_DENSITY);
  const space = u16(shot.get(COLOR_SPACE) ?? view.byteLength);
  const rule = under(shot, RULE_DIRECTORY).get(RULE) ?? view.byteLength;
  return {
    orientation: orientation >= 1 && orientation <= 8 ? orientation : 1,
    density: useful ? density : null,
    adobeRgb: space === ADOBE_SPACE || (space === UNCALIBRATED && lettersOf(tiff.subarray(rule, rule + ADOBE_RULE.length)) === ADOBE_RULE),
    clues,
    camera,
  };
}

const twoBytes = (value: number) => [value >>> 8, value & 0xff];
const fourBytes = (value: number) => [...twoBytes(value >>> 16), ...twoBytes(value & 0xffff)];
const short = (value: number) => [...twoBytes(value), 0, 0];
const entry = (tag: number, type: number, value: readonly number[], count = 1) => [...twoBytes(tag), ...twoBytes(type), ...fourBytes(count), ...value];
const directoryOf = (entries: readonly (readonly number[])[]) => [...twoBytes(entries.length), ...entries.flat(), ...fourBytes(0)];
const directoryBytes = (entries: number) => 2 + entries * ENTRY_BYTES + 4;

/** Deux répertoires, l'un derrière l'autre : les couleurs, puis la règle qui les nomme. `at` : où le premier commence. */
function adobeColors(at: number): number[] {
  const space = [entry(COLOR_SPACE, SHORT, short(UNCALIBRATED)), entry(RULE_DIRECTORY, LONG, fourBytes(at + directoryBytes(2)))];
  return [...directoryOf(space), ...directoryOf([entry(RULE, LETTERS, Array.from(ADOBE_RULE, (letter) => letter.charCodeAt(0)), ADOBE_RULE.length)])];
}

/** Les notes réduites à ces mesures : sans elles, une photo arriverait couchée, et un scan d'une page A4 s'annoncerait large de 87 centimètres. */
export function measuresOnly({ orientation, density, adobeRgb }: Measures): Bytes {
  // Derrière le premier répertoire viennent les fractions, puis les deux qui disent les couleurs.
  const fractions = density?.flatMap((value) => [...fourBytes(value), ...fourBytes(1)]) ?? [];
  const after = VALUE_AT + directoryBytes(1 + (density === null ? 0 : 3) + (adobeRgb ? 1 : 0));
  const entries = [entry(ORIENTATION, SHORT, short(orientation))];
  if (density !== null) entries.push(entry(ACROSS, FRACTION, fourBytes(after)), entry(DOWN, FRACTION, fourBytes(after + 8)), entry(UNIT, SHORT, short(INCH)));
  if (adobeRgb) entries.push(entry(EXIF_DIRECTORY, LONG, fourBytes(after + fractions.length)));
  const colors = adobeRgb ? adobeColors(after + fractions.length) : [];
  return Uint8Array.from([0x4d, 0x4d, 0, 0x2a, ...fourBytes(VALUE_AT), ...directoryOf(entries), ...fractions, ...colors]);
}

/** Ce qu'on garde des notes de l'appareil ; null, comme pour presque toutes les photos déjà droites, quand rien n'y sert. */
export function notesLeft(measures: Measures): Bytes | null {
  return measures.orientation === 1 && measures.density === null && !measures.adobeRgb ? null : measuresOnly(measures);
}
