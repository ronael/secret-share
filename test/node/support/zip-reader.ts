/**
 * Lit une archive ZIP comme le ferait un outil d'extraction : la fin d'abord, puis le
 * répertoire, puis chaque fichier. Tout ce qui est écrit deux fois doit dire la même chose.
 * N'emploie rien du code qui l'écrit.
 */
import { crc32 } from "node:zlib";

export interface ZippedFile {
  name: string;
  content: Buffer;
  /** La date écrite dans l'archive, qui ne dit pas de quel fuseau : lue comme une date d'ici. */
  modified: Date;
}

/** Signatures, tailles fixes, et où commencent les champs que les deux fiches ont en commun. */
const END = { signature: 0x06054b50, bytes: 22 };
const LISTED = { signature: 0x02014b50, bytes: 46, common: 6 };
const LOCAL = { signature: 0x04034b50, bytes: 30, common: 4 };

const UTF8_NAMES = 0x0800;

function check(condition: boolean, problem: string): void {
  if (!condition) throw new Error(`Archive mal formée : ${problem}`);
}

/** Version, drapeaux, méthode, heure, date, somme, tailles : les mêmes devant le fichier et dans le répertoire. */
function commonFields(archive: Buffer, at: number) {
  return {
    version: archive.readUInt16LE(at),
    flags: archive.readUInt16LE(at + 2),
    method: archive.readUInt16LE(at + 4),
    time: archive.readUInt16LE(at + 6),
    date: archive.readUInt16LE(at + 8),
    sum: archive.readUInt32LE(at + 10),
    packedSize: archive.readUInt32LE(at + 14),
    size: archive.readUInt32LE(at + 18),
    nameBytes: archive.readUInt16LE(at + 22),
    extraBytes: archive.readUInt16LE(at + 24),
  };
}

function readFile(archive: Buffer, at: number, listed: ReturnType<typeof commonFields>, name: string): { content: Buffer; next: number } {
  check(archive.readUInt32LE(at) === LOCAL.signature, `rien à l'endroit annoncé pour ${name}`);
  const local = commonFields(archive, at + LOCAL.common);
  check(JSON.stringify(local) === JSON.stringify(listed), `deux fiches différentes pour ${name}`);
  const nameAt = at + LOCAL.bytes;
  const start = nameAt + local.nameBytes + local.extraBytes;
  check(archive.toString("utf8", nameAt, nameAt + local.nameBytes) === name, `deux noms pour ${name}`);
  check(local.method === 0 && local.packedSize === local.size, `${name} n'est pas rangé tel quel`);
  check(local.flags === UTF8_NAMES, `le nom ${name} n'est pas annoncé en UTF-8, ou la fiche renvoie à plus loin`);
  const content = archive.subarray(start, start + local.size);
  check(content.length === local.size && crc32(content) === local.sum, `${name} est abîmé`);
  return { content, next: start + local.size };
}

export function readZip(bytes: Uint8Array): ZippedFile[] {
  const archive = Buffer.from(bytes);
  const endAt = archive.length - END.bytes;
  check(archive.readUInt32LE(endAt) === END.signature, "pas de fin");
  const count = archive.readUInt16LE(endAt + 10);
  check(archive.readUInt16LE(endAt + 8) === count, "plusieurs disques");
  const directoryAt = archive.readUInt32LE(endAt + 16);
  check(directoryAt + archive.readUInt32LE(endAt + 12) === endAt, "le répertoire ne touche pas la fin");

  const files: ZippedFile[] = [];
  let at = directoryAt;
  let next = 0;
  for (let index = 0; index < count; index++) {
    check(archive.readUInt32LE(at) === LISTED.signature, "répertoire illisible");
    const listed = commonFields(archive, at + LISTED.common);
    const name = archive.toString("utf8", at + LISTED.bytes, at + LISTED.bytes + listed.nameBytes);
    const start = archive.readUInt32LE(at + 42);
    check(start === next, `des octets perdus avant ${name}`);
    const file = readFile(archive, start, listed, name);
    const { date, time } = listed;
    const modified = new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2);
    files.push({ name, content: file.content, modified });
    next = file.next;
    at += LISTED.bytes + listed.nameBytes + listed.extraBytes + archive.readUInt16LE(at + 32);
  }
  check(next === directoryAt && at === endAt, "des octets perdus autour du répertoire");
  return files;
}
