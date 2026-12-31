/**
 * Un PNG : des morceaux à la suite, chacun avec sa longueur, son nom, son contenu et une somme de contrôle.
 * Spécification : PNG, troisième édition (W3C).
 */
import type { Bytes } from "../../../../crypto";
import { crc32 } from "../checksum";
import { notesLeft, readExif } from "./exif";
import { lettersOf, type PhotoFile, startsWith, UnreadablePhotoError, WINDOW_BYTES } from "./photo-file";
import { cleanedProfile, isSharedName, PROFILE_NAME } from "./profile";
import { cluesInText, Keeping, type Piece, rewritten, type Stripped } from "./stripped";

/** Huit octets : le premier n'est pas une lettre, puis « PNG » et deux fins de ligne, qu'un transfert abîmé changerait. */
const START_BYTES = 8;

export const isPng = (start: Bytes) => start[0] === 0x89 && startsWith(start.subarray(1), "PNG\r\n\x1a\n");

/**
 * L'image, sa palette, ses couleurs, sa mesure, ses mouvements, et combien d'octets tient chacun au plus : les lecteurs
 * sautent ce qui dépasse. Tout autre morceau s'en va, même inconnu, s'il ne se dit pas indispensable.
 */
const DRAWING: ReadonlyMap<string, number> = new Map([
  ["IHDR", 13], ["PLTE", 768], ["IDAT", Infinity], ["IEND", 0], ["tRNS", 256], ["cHRM", 32], ["gAMA", 4], ["sBIT", 4], ["sRGB", 1],
  ["cICP", 4], ["mDCV", 24], ["cLLI", 8], ["bKGD", 6], ["hIST", 512], ["pHYs", 9], ["acTL", 8], ["fcTL", 26], ["fdAT", Infinity],
]);
/** Une majuscule en tête de son nom : sans ce morceau, l'image ne se lit pas. */
const isVital = (type: string) => /^[A-Z]/.test(type);

/** Le nom du profil de couleurs, quand ce n'est que celui que mettent d'eux-mêmes Chrome, macOS, Photoshop ou la bibliothèque PNG. */
const TECHNICAL_NAME = /^(?:_|icc|(?:Photoshop )?ICC ?[Pp]rofile|kCGColorSpace[A-Z]\w+)$/;
/** Un profil tient en quelques milliers d'octets. Bien plus long, décompressé, il remplirait la mémoire. */
const PROFILE_MAX_BYTES = 4 * 1024 * 1024;

/** Devant le contenu, la longueur et le nom ; derrière, la somme. */
const HEAD_BYTES = 8;
const SUM_BYTES = 4;

function chunk(type: string, content: Bytes): Bytes {
  const out = new Uint8Array(HEAD_BYTES + content.length + SUM_BYTES);
  const view = new DataView(out.buffer);
  view.setUint32(0, content.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(content, HEAD_BYTES);
  view.setUint32(HEAD_BYTES + content.length, crc32(out.subarray(4, HEAD_BYTES + content.length)));
  return out;
}

/** Des octets passés au travers d'un (dé)compresseur du navigateur. */
async function through(content: Bytes, stream: CompressionStream | DecompressionStream): Promise<Bytes> {
  const reader = new Blob([content]).stream().pipeThrough(stream).getReader();
  const parts: Bytes[] = [];
  let length = 0;
  for (let { value } = await reader.read(); value !== undefined; { value } = await reader.read()) {
    parts.push(value);
    length += value.length;
    if (length > PROFILE_MAX_BYTES) throw new UnreadablePhotoError();
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** Le profil de couleurs, compressé derrière son nom. S'il ne se relit pas, la photo n'est pas dite propre : sans lui, ses couleurs changeraient peut-être. */
async function keepColors(keeping: Keeping, piece: Piece, content: Bytes): Promise<void> {
  const zero = content.indexOf(0);
  // Après le nom, un zéro, puis la façon de compresser : il n'y en a qu'une.
  const packed = content.slice(zero + 2);
  const name = lettersOf(content.subarray(0, Math.max(0, zero)));
  const profile = await through(packed, new DecompressionStream("deflate"));
  const cleaned = cleanedProfile(profile);
  if (cleaned === profile && (isSharedName(name) || TECHNICAL_NAME.test(name))) {
    keeping.keep(piece);
    return;
  }
  const named = new TextEncoder().encode(`${PROFILE_NAME}\0\0`);
  const colors = cleaned === profile ? packed : await through(cleaned, new CompressionStream("deflate"));
  keeping.keep(chunk("iCCP", new Uint8Array(await new Blob([named, colors]).arrayBuffer())));
}

/** Un morceau qui ne dessine rien : ce qu'il dit, et ce qu'on garde des notes de l'appareil. */
function readNote(keeping: Keeping, type: string, at: number, bytes: Bytes, content: Bytes): void {
  if (type === "eXIf") {
    const facts = readExif(content);
    const left = notesLeft(facts);
    keeping.learn(facts.clues);
    keeping.note(facts, left && rewritten(at, bytes, chunk(type, left)));
  } else {
    keeping.learn(type === "tIME" ? ["date"] : cluesInText(content));
  }
}

export async function readPng(photo: PhotoFile): Promise<Stripped> {
  const keeping = new Keeping();
  let at = START_BYTES;
  keeping.keep({ from: 0, to: at });
  for (let type = ""; type !== "IEND"; ) {
    const head = await photo.bytes(at, HEAD_BYTES);
    const length = new DataView(head.buffer, head.byteOffset).getUint32(0);
    type = lettersOf(head.subarray(4));
    const end = at + HEAD_BYTES + length + SUM_BYTES;
    if (end > photo.size) throw new UnreadablePhotoError();
    const room = DRAWING.get(type);
    if (room !== undefined) {
      const piece = length > room ? chunk(type, await photo.bytes(at + HEAD_BYTES, room)) : { from: at, to: end };
      if (type === "pHYs") keeping.keepSize(piece, new Uint8Array());
      else keeping.keep(piece);
    } else if (type === "iCCP") {
      await keepColors(keeping, { from: at, to: end }, await photo.bytes(at + HEAD_BYTES, length));
    } else if (isVital(type)) {
      throw new UnreadablePhotoError();
    } else {
      const bytes = await photo.bytes(at, Math.min(end - at, WINDOW_BYTES));
      readNote(keeping, type, at, bytes, bytes.subarray(HEAD_BYTES, HEAD_BYTES + length));
    }
    at = end;
  }
  // La fin de l'image : ce qui suit n'est pas elle. Un recadrage y a déjà laissé le bas de la capture.
  return keeping;
}
