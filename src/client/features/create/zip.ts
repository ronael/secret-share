/**
 * Plusieurs fichiers réunis en une archive ZIP, écrite ici sans bibliothèque. Ils y sont
 * rangés tels quels, sans compression : le but est de les grouper, pas de les alléger.
 *
 * La taille et la somme de contrôle (CRC-32) d'un fichier sont écrites devant lui, pas après :
 * c'est la forme que lisent tous les outils, même les plus simples. Chaque fichier est donc lu
 * deux fois, pour sa somme puis pour partir. S'il a changé entre les deux, l'archive serait
 * abîmée : la seconde lecture le voit, et échoue.
 *
 * Format : APPNOTE.TXT de PKWARE, sections 4.3.7 (devant un fichier), 4.3.12 (répertoire) et
 * 4.3.16 (fin). `limits.fileMaxBytes` et `limits.archiveMaxFiles` tiennent l'archive loin des
 * 4 Go et des 65 535 fichiers qui demanderaient une extension du format, ZIP64.
 */
import type { Bytes, FileContent } from "../../../crypto";
import { archiveEntries } from "./archive-entries";
import { FileChangedError, readSlice } from "./read-file";

const FILE_SIGNATURE = 0x04034b50;
const DIRECTORY_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;

/** Format 2.0, le plus ancien qui convienne. */
const VERSION = 20;
/** Écrite « sous Unix » : sinon, la commande `unzip` d'un Mac lit les noms dans l'alphabet de MS-DOS, et perd les accents. */
const MADE_BY_UNIX = (3 << 8) | VERSION;
/** Un fichier ordinaire, que son propriétaire peut modifier et les autres lire (-rw-r--r--). */
const ORDINARY_FILE = 0o100644 * 0x10000;
/** Les noms sont en UTF-8. */
const UTF8_NAMES = 1 << 11;
const NOT_COMPRESSED = 0;

/** Octets écrits pour un fichier, en plus de lui et de son nom : devant lui, puis dans le répertoire. */
const RECORD_BYTES = 30 + 46;
const END_BYTES = 22;

/** Lu à la fois pour calculer une somme : aucun fichier n'entre entier en mémoire. */
const READ_BYTES = 1024 * 1024;

const encoder = new TextEncoder();

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value & 1) === 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

/** La somme de contrôle du format. `seen` : celle des octets d'avant, pour la calculer en plusieurs fois. */
export function crc32(bytes: Uint8Array, seen = 0): number {
  let value = ~seen;
  for (let index = 0; index < bytes.length; index++) {
    value = (value >>> 8) ^ (CRC_TABLE[(value ^ (bytes[index] ?? 0)) & 0xff] ?? 0);
  }
  return ~value >>> 0;
}

/** Celle d'un fichier entier, lu bout par bout. */
export async function checksum(file: File, signal?: AbortSignal): Promise<number> {
  let sum = 0;
  for (let start = 0; start < file.size; start += READ_BYTES) {
    const bytes = await readSlice(file, start, Math.min(start + READ_BYTES, file.size));
    signal?.throwIfAborted();
    sum = crc32(bytes, sum);
  }
  return sum;
}

type Field = readonly [bytes: 2 | 4, value: number];

/** Des nombres à la suite, l'octet de poids faible devant, comme partout dans le format. */
function record(fields: readonly Field[]): Bytes {
  const out = new Uint8Array(fields.reduce((sum, [bytes]) => sum + bytes, 0));
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const [bytes, value] of fields) {
    if (bytes === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
    offset += bytes;
  }
  return out;
}

/**
 * L'heure puis la date écrites avec chaque fichier, à la façon de MS-DOS : minuit, le jour de l'envoi en
 * UTC, que le destinataire connaît déjà. La date du fichier et l'heure locale lui diraient quand on y a
 * travaillé, et dans quel fuseau on se trouve.
 */
function sendingDay(): Field[] {
  const today = new Date();
  return [
    [2, 0],
    [2, ((today.getUTCFullYear() - 1980) << 9) | ((today.getUTCMonth() + 1) << 5) | today.getUTCDate()],
  ];
}

/** Un bout de l'archive : des octets écrits ici, ou un fichier, lu seulement quand il part. */
interface Section {
  readonly start: number;
  readonly size: number;
  read(start: number, end: number): Bytes | Promise<Bytes>;
}

/** Relit un fichier pour l'envoyer, et vérifie à la fin que c'est bien celui de la première lecture. */
function verified(file: File, sum: number): Section["read"] {
  let seen = 0;
  return async (start, end) => {
    const bytes = await readSlice(file, start, end);
    seen = crc32(bytes, seen);
    if (end === file.size && seen !== sum) throw new FileChangedError(file);
    return bytes;
  };
}

/** La taille exacte de l'archive, connue sans rien lire. */
export function zipSize(files: readonly File[]): number {
  return archiveEntries(files).reduce((total, { file, name }) => total + RECORD_BYTES + 2 * encoder.encode(name).length + file.size, END_BYTES);
}

/**
 * Prépare l'archive : les sommes sont calculées ici, le reste s'écrit à mesure qu'on le demande.
 * À lire une seule fois, dans l'ordre, comme le fait le chiffreur : autrement, les sommes de la
 * seconde lecture ne tomberaient pas juste.
 */
export async function zip(files: readonly File[], signal?: AbortSignal): Promise<FileContent> {
  const sections: Section[] = [];
  const directory: Bytes[] = [];
  const day = sendingDay();
  let size = 0;
  const add = (bytes: number, read: Section["read"]) => {
    sections.push({ start: size, size: bytes, read });
    size += bytes;
  };
  const write = (...pieces: readonly Bytes[]) => {
    for (const piece of pieces) add(piece.length, (start, end) => piece.subarray(start, end));
  };

  for (const entry of archiveEntries(files)) {
    const { file } = entry;
    const name = encoder.encode(entry.name);
    const sum = await checksum(file, signal);
    // Devant le fichier et dans le répertoire, la même fiche.
    const common: Field[] = [
      [2, VERSION],
      [2, UTF8_NAMES],
      [2, NOT_COMPRESSED],
      ...day,
      [4, sum],
      [4, file.size], // compressé
      [4, file.size], // d'origine
      [2, name.length],
      [2, 0], // champs en plus
    ];
    const listed = record([
      [4, DIRECTORY_SIGNATURE],
      [2, MADE_BY_UNIX],
      ...common,
      [2, 0], // commentaire
      [2, 0], // numéro du disque
      [2, 0], // texte ou binaire : non précisé
      [4, ORDINARY_FILE],
      [4, size], // où commence le fichier
    ]);
    directory.push(listed, name);
    write(record([[4, FILE_SIGNATURE], ...common]), name);
    add(file.size, verified(file, sum));
  }

  const directoryStart = size;
  write(...directory);
  write(
    record([
      [4, END_SIGNATURE],
      [2, 0], // numéro de ce disque
      [2, 0], // disque où commence le répertoire
      [2, files.length], // fichiers sur ce disque
      [2, files.length], // en tout
      [4, size - directoryStart],
      [4, directoryStart],
      [2, 0], // commentaire
    ]),
  );

  const read = async (start: number, end: number) => {
    const out = new Uint8Array(end - start);
    for (const section of sections) {
      const from = Math.max(start, section.start);
      const to = Math.min(end, section.start + section.size);
      if (from < to) out.set(await section.read(from - section.start, to - section.start), from - start);
    }
    return out.buffer;
  };
  return { size, slice: (start, end) => ({ arrayBuffer: () => read(start, end) }) };
}
