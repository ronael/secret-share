import { riskyExtension } from "./risky-file";

const END_SIGNATURE = 0x06054b50;
const LISTED_SIGNATURE = 0x02014b50;

/** La fin d'une archive : 22 octets, puis un commentaire de 65 535 octets au plus. */
const END_BYTES = 22;
const COMMENT_MAX_BYTES = 0xffff;

/** Une fiche du répertoire, sans le nom et les champs qui la suivent. */
const RECORD_BYTES = 46;

/** De quoi lister des dizaines de milliers de fichiers. Au-delà, la page figerait : on n'y regarde pas. */
const DIRECTORY_MAX_BYTES = 8 * 1024 * 1024;

/** La liste des fichiers, que toute archive ZIP garde à sa fin. Null si on ne la trouve pas. */
async function directoryOf(archive: Blob): Promise<Uint8Array | null> {
  const tail = new DataView(await archive.slice(-(END_BYTES + COMMENT_MAX_BYTES)).arrayBuffer());
  let end = tail.byteLength - END_BYTES;
  while (end >= 0 && tail.getUint32(end, true) !== END_SIGNATURE) end -= 1;
  if (end < 0) return null;
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  return size > DIRECTORY_MAX_BYTES ? null : new Uint8Array(await archive.slice(start, start + size).arrayBuffer());
}

/**
 * L'extension du premier fichier risqué que contient une archive ZIP, ou null. Rien n'est
 * extrait : on ne lit que les noms, dossiers compris, car une application de Mac en est un.
 *
 * Une aide, pas une barrière : une archive d'un autre format, ou truquée pour cacher sa liste,
 * passe sans rien dire, comme elle le faisait déjà.
 */
export async function riskyExtensionInside(name: string, content: Blob): Promise<string | null> {
  if (!/\.zip$/i.test(name)) return null;
  const directory = await directoryOf(content);
  if (directory === null) return null;
  const view = new DataView(directory.buffer);
  const decoder = new TextDecoder();
  let at = 0;
  while (at + RECORD_BYTES <= view.byteLength && view.getUint32(at, true) === LISTED_SIGNATURE) {
    const end = at + RECORD_BYTES + view.getUint16(at + 28, true);
    for (const part of decoder.decode(directory.subarray(at + RECORD_BYTES, end)).split("/")) {
      const extension = riskyExtension(part);
      if (extension !== null) return extension;
    }
    // Des champs en plus, puis un commentaire, séparent un nom de la fiche suivante.
    at = end + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return null;
}
