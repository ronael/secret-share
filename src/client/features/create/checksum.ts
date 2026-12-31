/**
 * Un fichier choisi est-il encore le même au moment de partir ? Chrome et Safari refusent de relire un fichier
 * réenregistré. Firefox, lui, lit sans rien dire ce qui a pris sa place, coupé à l'ancienne longueur : une photo
 * nettoyée retrouverait son lieu, un document arriverait abîmé. On se fie donc à sa somme de contrôle.
 */
import type { FileContent } from "../../../crypto";
import { FileChangedError, readSlice } from "./read-file";

/** Lu à la fois pour calculer une somme : aucun fichier n'entre entier en mémoire. */
const READ_BYTES = 1024 * 1024;

/**
 * Ce que chaque octet change à la somme, selon qu'il est lu le dernier, ou suivi d'un, de deux ou de trois autres. Des
 * nombres signés, comme ceux que rendent les opérations bit à bit : les navigateurs calculent alors sans rien convertir.
 */
const LAST = Int32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value & 1) === 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
const earlier = (table: Int32Array) => table.map((value) => (value >>> 8) ^ (LAST[value & 0xff] ?? 0));
const THIRD = earlier(LAST);
const SECOND = earlier(THIRD);
const FIRST = earlier(SECOND);

/** CRC-32, la somme de contrôle des formats ZIP et PNG. `seen` : celle des octets d'avant, pour la calculer en plusieurs fois. */
export function crc32(bytes: Uint8Array, seen = 0): number {
  let value = ~seen;
  let index = 0;
  // Quatre octets à la fois : trois fois plus vite au moins, pour des fichiers de 100 Mo qu'on relit avant de les envoyer.
  for (; index + 4 <= bytes.length; index += 4) {
    value ^= (bytes[index] ?? 0) | ((bytes[index + 1] ?? 0) << 8) | ((bytes[index + 2] ?? 0) << 16) | ((bytes[index + 3] ?? 0) << 24);
    value = (FIRST[value & 0xff] ?? 0) ^ (SECOND[(value >>> 8) & 0xff] ?? 0) ^ (THIRD[(value >>> 16) & 0xff] ?? 0) ^ (LAST[value >>> 24] ?? 0);
  }
  for (; index < bytes.length; index++) value = (value >>> 8) ^ (LAST[(value ^ (bytes[index] ?? 0)) & 0xff] ?? 0);
  return ~value >>> 0;
}

/** Celle d'un fichier entier, lu bout par bout. */
async function checksum(file: File, signal: AbortSignal | undefined): Promise<number> {
  let sum = 0;
  for (let start = 0; start < file.size; start += READ_BYTES) {
    const bytes = await readSlice(file, start, Math.min(start + READ_BYTES, file.size));
    signal?.throwIfAborted();
    sum = crc32(bytes, sum);
  }
  return sum;
}

const firstSums = new WeakMap<File, number>();

/** Celle qu'avait un fichier la première fois qu'on l'a lu en entier. La page la prend dès qu'on le choisit. */
export async function firstSum(file: File, signal?: AbortSignal): Promise<number> {
  const sum = firstSums.get(file) ?? (await checksum(file, signal));
  // Une autre lecture a pu finir entre-temps : c'est alors la sienne qui compte.
  const first = firstSums.get(file) ?? sum;
  firstSums.set(file, first);
  return first;
}

/** Refuse un fichier modifié, déplacé ou effacé depuis cette première lecture. */
export async function expectUnchanged(file: File, signal?: AbortSignal): Promise<void> {
  const sum = await firstSum(file, signal);
  if ((await checksum(file, signal)) !== sum) throw new FileChangedError(file);
}

/** Le contenu d'un fichier, à lire une seule fois et dans l'ordre, comme le chiffreur : s'il a changé, son dernier bout ne se lit pas. */
export async function contentOf(file: File, signal?: AbortSignal): Promise<FileContent> {
  const sum = await firstSum(file, signal);
  let seen = 0;
  const read = async (start: number, end: number) => {
    const bytes = await readSlice(file, start, end);
    seen = crc32(bytes, seen);
    if (end === file.size && seen !== sum) throw new FileChangedError(file);
    return bytes.buffer;
  };
  return { size: file.size, slice: (start, end) => ({ arrayBuffer: () => read(start, end) }) };
}
