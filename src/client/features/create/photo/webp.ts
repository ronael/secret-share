/**
 * Un WebP : un en-tête qui annonce sa taille, puis des morceaux, chacun avec son nom et sa longueur. Un
 * nombre s'y écrit l'octet de poids faible devant. Spécification : WebP Container (RFC 9649).
 */
import type { Bytes } from "../../../../crypto";
import { notesLeft, readExif } from "./exif";
import { lettersOf, type PhotoFile, UnreadablePhotoError, WINDOW_BYTES } from "./photo-file";
import { cleanedProfile } from "./profile";
import { cluesInText, Keeping, type Piece, rewritten, type Stripped } from "./stripped";

/** L'image et sa transparence. Tout autre morceau s'en va, même inconnu. */
const DRAWING = new Set(["VP8 ", "VP8L", "ALPH"]);

const START_BYTES = 12;
const HEAD_BYTES = 8;
/** Devant chaque image d'une suite : sa place, sa taille, sa durée. Ses propres morceaux viennent derrière. */
const FRAME_BYTES = 16;
/** L'en-tête étendu : ce que contient le fichier, et la taille de l'image. */
const EXTENDED_BYTES = 10;
/** Pour une suite d'images : la couleur du fond, et combien de fois la rejouer. */
const LOOP_BYTES = 6;

/** Ce que l'en-tête étendu annonce : ce que note l'appareil, et ce qu'écrivent les applications. */
const HAS_EXIF = 0x08;
const HAS_XMP = 0x04;

const lengthAt = (bytes: Bytes, at: number) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, true);
const bytesIn = (pieces: readonly Piece[]) => pieces.reduce((sum, piece) => sum + ("from" in piece ? piece.to - piece.from : piece.length), 0);

function chunk(name: string, content: Bytes): Bytes {
  const out = new Uint8Array(HEAD_BYTES + content.length);
  out.set(new TextEncoder().encode(name));
  new DataView(out.buffer).setUint32(4, content.length, true);
  out.set(content, HEAD_BYTES);
  return out;
}

interface Chunk {
  readonly type: string;
  readonly from: number;
  readonly to: number;
  /** Le morceau entier, nom et longueur compris ; d'un très gros, seulement le début. */
  readonly bytes: Bytes;
  readonly content: Bytes;
}

async function* chunks(photo: PhotoFile, first: number, last: number): AsyncGenerator<Chunk> {
  for (let at = first; at < last; ) {
    const head = await photo.bytes(at, HEAD_BYTES);
    const type = lettersOf(head.subarray(0, 4));
    const length = lengthAt(head, 4);
    if (at + HEAD_BYTES + length > last) throw new UnreadablePhotoError();
    // Un contenu de longueur impaire est suivi d'un octet de bourrage.
    const to = Math.min(at + HEAD_BYTES + length + (length % 2), last);
    const bytes = await photo.bytes(at, Math.min(to - at, WINDOW_BYTES));
    yield { type, from: at, to, bytes, content: bytes.subarray(HEAD_BYTES, HEAD_BYTES + length) };
    at = to;
  }
}

/** Une image d'une suite, avec ce qui la dessine, et rien d'autre. */
async function keepFrame(photo: PhotoFile, { from, to, bytes }: Chunk, keeping: Keeping): Promise<void> {
  const first = HEAD_BYTES + FRAME_BYTES;
  const parts: Piece[] = [];
  for await (const part of chunks(photo, from + first, to)) {
    if (DRAWING.has(part.type)) parts.push({ from: part.from, to: part.to });
    else keeping.learn(part.type === "EXIF" ? readExif(part.content).clues : cluesInText(part.content));
  }
  const head = bytes.slice(0, first);
  new DataView(head.buffer).setUint32(4, FRAME_BYTES + bytesIn(parts), true);
  for (const piece of [rewritten(from, bytes.subarray(0, first), head), ...parts]) keeping.keep(piece);
}

export async function readWebp(photo: PhotoFile): Promise<Stripped> {
  const keeping = new Keeping();
  const start = (await photo.bytes(0, START_BYTES)).slice();
  // Certaines annoncent un octet de trop. Une image vraiment coupée, elle, s'arrête au milieu d'un morceau.
  const last = Math.min(HEAD_BYTES + lengthAt(start, 4), photo.size);
  let extended: Bytes | null = null;
  for await (const part of chunks(photo, START_BYTES, last)) {
    const { type, from, to, bytes, content } = part;
    if (type === "VP8X") {
      extended = bytes;
    } else if (DRAWING.has(type)) {
      keeping.keep({ from, to });
    } else if (type === "ANIM") {
      keeping.keep(rewritten(from, bytes, chunk(type, content.slice(0, LOOP_BYTES))));
    } else if (type === "ANMF") {
      await keepFrame(photo, part, keeping);
    } else if (type === "ICCP") {
      const whole = await photo.bytes(from, to - from);
      const colors = whole.slice();
      colors.set(cleanedProfile(whole.slice(HEAD_BYTES, HEAD_BYTES + lengthAt(whole, 4))), HEAD_BYTES);
      keeping.keep(rewritten(from, whole, colors));
    } else if (type === "EXIF") {
      const facts = readExif(content);
      const left = notesLeft(facts);
      keeping.learn(facts.clues);
      keeping.note(facts, left && rewritten(from, bytes, chunk(type, left)));
    } else {
      keeping.learn(cluesInText(content));
    }
  }

  const pieces = (notes: boolean): readonly Piece[] => {
    const rest = [...keeping.pieces(notes)];
    if (extended !== null) {
      const flags = chunk("VP8X", extended.slice(HEAD_BYTES, HEAD_BYTES + EXTENDED_BYTES));
      flags[HEAD_BYTES] = ((flags[HEAD_BYTES] ?? 0) & ~(HAS_EXIF | HAS_XMP)) | (notes && keeping.hasNotes ? HAS_EXIF : 0);
      rest.unshift(rewritten(START_BYTES, extended, flags));
    }
    const header = start.slice();
    new DataView(header.buffer).setUint32(4, bytesIn(rest) + START_BYTES - HEAD_BYTES, true);
    return [rewritten(0, start, header), ...rest];
  };
  return { clues: keeping.clues, orientation: keeping.orientation, pieces };
}
