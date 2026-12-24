import { riskyExtension, visibleExtension } from "./risky-file";

const END_SIGNATURE = 0x06054b50;
const LISTED_SIGNATURE = 0x02014b50;

/** La fin d'une archive ZIP : 22 octets, puis un commentaire de 65 535 octets au plus. */
const END_BYTES = 22;
const COMMENT_MAX_BYTES = 0xffff;

/** Une fiche du répertoire, sans le nom et les champs qui la suivent. */
const RECORD_BYTES = 46;

/** De quoi lister des dizaines de milliers de fichiers. Au-delà, la page figerait : on n'y regarde pas. */
const DIRECTORY_MAX_BYTES = 8 * 1024 * 1024;

/** Ce qui s'ouvre d'un double clic et en contient d'autres. La page ne sait lire que la liste d'un ZIP. */
const ZIPS: ReadonlySet<string> = new Set(["zip", "zipx"]);
const OTHER_ARCHIVES: ReadonlySet<string> = new Set("7z rar tar gz tgz bz2 tbz tbz2 xz txz zst tzst lzma z lzh lha arj ace cpio cpgz 001".split(" "));
const isArchive = (extension: string) => ZIPS.has(extension) || OTHER_ARCHIVES.has(extension);

/** Ce qu'on apprend d'une archive : rien à signaler, un fichier risqué, ou qu'on ne voit pas tout ce qu'elle contient. */
export type Inside = { readonly found: "nothing" } | { readonly found: "risky"; readonly extension: string } | { readonly found: "unreadable" };

const NOTHING: Inside = { found: "nothing" };
export const UNREADABLE: Inside = { found: "unreadable" };

/**
 * La liste des fichiers, que toute archive ZIP garde à sa fin. Elle peut commencer à deux endroits :
 * juste avant cette fin, ou là où l'archive l'annonce. Des octets ajoutés devant l'archive faussent
 * le second, et la plupart des outils l'ouvrent quand même.
 */
async function directoriesOf(archive: Blob): Promise<Uint8Array<ArrayBuffer>[]> {
  const tail = new DataView(await archive.slice(-(END_BYTES + COMMENT_MAX_BYTES)).arrayBuffer());
  let end = tail.byteLength - END_BYTES;
  while (end >= 0 && tail.getUint32(end, true) !== END_SIGNATURE) end -= 1;
  const size = end < 0 ? Infinity : tail.getUint32(end + 12, true);
  if (size > DIRECTORY_MAX_BYTES) return [];
  const starts = new Set([archive.size - tail.byteLength + end - size, tail.getUint32(end + 16, true)]);
  const possible = [...starts].filter((start) => start >= 0);
  return Promise.all(possible.map(async (start) => new Uint8Array(await archive.slice(start, start + size).arrayBuffer())));
}

/** Lit les noms, dossiers compris, car une application de Mac en est un. Une archive rangée dans celle-ci n'y montre que le sien. */
function inspect(directory: Uint8Array<ArrayBuffer>): Inside {
  const view = new DataView(directory.buffer);
  const decoder = new TextDecoder();
  let at = 0;
  let nested = false;
  while (at + RECORD_BYTES <= view.byteLength && view.getUint32(at, true) === LISTED_SIGNATURE) {
    const end = at + RECORD_BYTES + view.getUint16(at + 28, true);
    for (const part of decoder.decode(directory.subarray(at + RECORD_BYTES, end)).split("/")) {
      const extension = riskyExtension(part);
      if (extension !== null) return { found: "risky", extension };
      nested ||= isArchive(visibleExtension(part));
    }
    // Des champs en plus, puis un commentaire, séparent un nom de la fiche suivante.
    at = end + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  // Une liste vide, qui s'arrête en route ou qui nomme une autre archive ne dit pas tout.
  return at > 0 && at === view.byteLength && !nested ? NOTHING : UNREADABLE;
}

/**
 * Cherche un fichier risqué dans une archive reçue, sans rien en extraire : on ne lit que sa liste.
 * Une aide, pas une barrière : une archive truquée peut annoncer autre chose que ce qu'elle contient.
 */
export async function insideArchive(name: string, content: Blob): Promise<Inside> {
  const extension = visibleExtension(name);
  if (OTHER_ARCHIVES.has(extension)) return UNREADABLE;
  if (!ZIPS.has(extension)) return NOTHING;
  const lists = (await directoriesOf(content)).map(inspect);
  return lists.find(({ found }) => found === "risky") ?? lists.find(({ found }) => found === "nothing") ?? UNREADABLE;
}
