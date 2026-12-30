/**
 * Un JPEG : des morceaux à la suite, chacun annoncé par une marque et sa longueur, puis les données de
 * l'image, sans longueur, jusqu'à la marque suivante. Spécification : ITU-T T.81, annexe B.
 */
import type { Bytes } from "../../../../crypto";
import { EXIF_PREFIX, orientationOnly, readExif } from "./exif";
import { lettersOf, type PhotoFile, startsWith, UnreadablePhotoError, WINDOW_BYTES } from "./photo-file";
import { cleanedProfile } from "./profile";
import { cluesInText, Keeping, rewritten, type Stripped } from "./stripped";

const END = 0xd9;
const SCAN = 0xda;
const JFIF = 0xe0;
const EXIF = 0xe1;
const COLORS = 0xe2;
const ADOBE = 0xee;

/** L'en-tête JFIF sans sa vignette, et celui d'Adobe, qui dit comment lire les couleurs. */
const JFIF_BYTES = 14;
const ADOBE_BYTES = 12;
/** Devant chaque bout du profil de couleurs, trop long parfois pour un seul morceau : son nom, son rang, et leur nombre. */
const PROFILE_PREFIX = "ICC_PROFILE\0";
const PROFILE_HEAD_BYTES = PROFILE_PREFIX.length + 2;

/** Mesures, tables, données et fin : ce qui dessine l'image. Tout autre morceau s'en va, même inconnu. */
const draws = (marker: number) => (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8) || (marker >= END && marker <= 0xdf);

interface Segment {
  readonly marker: number;
  readonly from: number;
  readonly to: number;
  /** Le morceau, marque et longueur comprises, mais sans les données de l'image. */
  readonly bytes: Bytes;
}

function segment(marker: number, content: readonly number[]): Bytes {
  const length = content.length + 2;
  return Uint8Array.from([0xff, marker, length >>> 8, length & 0xff, ...content]);
}

/** Où commence le morceau suivant, après l'image, du remplissage ou des octets perdus ; s'il n'y en a plus, au bout du fichier. */
async function nextMark(photo: PhotoFile, from: number): Promise<number> {
  let at = from;
  while (at + 1 < photo.size) {
    const bytes = await photo.bytes(at, Math.min(WINDOW_BYTES, photo.size - at));
    for (let index = bytes.indexOf(0xff); index >= 0 && index + 1 < bytes.length; index = bytes.indexOf(0xff, index + 1)) {
      const next = bytes[index + 1] ?? 0;
      // « FF 00 » est un octet de l'image, « FF D0 » à « FF D7 » une reprise, « FF FF » du remplissage.
      if (next !== 0 && next !== 0xff && (next < 0xd0 || next > 0xd7)) return at + index;
    }
    // Le dernier octet lu revient en tête de la fenêtre suivante : une marque peut être à cheval.
    at += bytes.length - 1;
  }
  return photo.size;
}

async function* segments(photo: PhotoFile): AsyncGenerator<Segment> {
  let at = 2;
  let drawn = false;
  // Sans marque de fin, le fichier s'arrête avec les données de l'image : tous les lecteurs l'acceptent.
  while (!drawn || at < photo.size) {
    const [mark, marker = 0] = await photo.bytes(at, 2);
    if (mark !== 0xff || marker === 0 || marker === 0xff) {
      // Les navigateurs sautent ce qui traîne entre deux morceaux : on le saute aussi, sans le garder.
      at = await nextMark(photo, at);
      continue;
    }
    if (marker === END) {
      if (!drawn) throw new UnreadablePhotoError();
      yield { marker, from: at, to: at + 2, bytes: new Uint8Array() };
      return;
    }
    const [high = 0, low = 0] = await photo.bytes(at + 2, 2);
    const length = (high << 8) | low;
    if (length < 2) throw new UnreadablePhotoError();
    const bytes = await photo.bytes(at, 2 + length);
    const to = marker === SCAN ? await nextMark(photo, at + bytes.length) : at + bytes.length;
    drawn ||= marker === SCAN;
    yield { marker, from: at, to, bytes };
    at = to;
  }
}

/** Ce qu'on garde d'un morceau qui ne dessine pas l'image, mais aide à la lire ; null : rien. */
function helpful(marker: number, content: Bytes): Bytes | null {
  // La vignette de l'en-tête montre parfois la photo d'avant son recadrage : il n'en reste que la mesure.
  if (marker === JFIF && startsWith(content, "JFIF\0") && content.length >= JFIF_BYTES) {
    return segment(marker, [...content.subarray(0, JFIF_BYTES - 2), 0, 0]);
  }
  if (marker === ADOBE && startsWith(content, "Adobe") && content.length >= ADOBE_BYTES) return segment(marker, [...content.subarray(0, ADOBE_BYTES)]);
  return null;
}

/** Un bout du profil de couleurs, et sa place parmi les morceaux gardés. */
interface ProfilePart {
  readonly index: number;
  readonly from: number;
  readonly bytes: Bytes;
}

/** Le profil de couleurs, nettoyé d'un seul tenant ; chacun de ses bouts retrouve ensuite sa place. */
async function cleanColors(keeping: Keeping, parts: readonly ProfilePart[]): Promise<void> {
  const rank = ({ bytes }: ProfilePart) => bytes[4 + PROFILE_PREFIX.length] ?? 0;
  const ordered = parts.toSorted((one, other) => rank(one) - rank(other));
  const whole = new Blob(ordered.map(({ bytes }) => bytes.subarray(4 + PROFILE_HEAD_BYTES)));
  const profile = cleanedProfile(new Uint8Array(await whole.arrayBuffer()));
  let at = 0;
  for (const { index, from, bytes } of ordered) {
    const part = bytes.slice();
    const length = part.length - 4 - PROFILE_HEAD_BYTES;
    part.set(profile.subarray(at, at + length), 4 + PROFILE_HEAD_BYTES);
    keeping.replace(index, rewritten(from, bytes, part));
    at += length;
  }
}

/** Derrière l'image, la vidéo d'une photo animée : comme tout film de ce genre, elle commence par ces quatre lettres. */
async function hidesVideo(photo: PhotoFile, from: number): Promise<boolean> {
  for (let at = from; at < photo.size; at += WINDOW_BYTES - 3) {
    if (lettersOf(await photo.bytes(at, Math.min(WINDOW_BYTES, photo.size - at))).includes("ftyp")) return true;
  }
  return false;
}

export async function readJpeg(photo: PhotoFile): Promise<Stripped> {
  const keeping = new Keeping();
  const colors: ProfilePart[] = [];
  keeping.keep({ from: 0, to: 2 });
  for await (const { marker, from, to, bytes } of segments(photo)) {
    const content = bytes.subarray(4);
    const help = helpful(marker, content);
    if (draws(marker)) {
      keeping.keep({ from, to });
      if (marker === END && (await hidesVideo(photo, to))) keeping.learn(["video"]);
    } else if (marker === COLORS && startsWith(content, PROFILE_PREFIX) && content.length >= PROFILE_HEAD_BYTES) {
      colors.push({ index: keeping.keep({ from, to }), from, bytes });
    } else if (help !== null) {
      keeping.keep(rewritten(from, bytes, help));
    } else if (marker === EXIF && startsWith(content, EXIF_PREFIX)) {
      const { clues, orientation } = readExif(content);
      keeping.learn(clues);
      keeping.turn(orientation, rewritten(from, bytes, segment(EXIF, [...content.subarray(0, EXIF_PREFIX.length), ...orientationOnly(orientation)])));
    } else {
      keeping.learn(cluesInText(content));
    }
  }
  await cleanColors(keeping, colors);
  return keeping;
}
