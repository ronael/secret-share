import { clampFileName, cleanFileName } from "../../../crypto";
import { splitFileName } from "../../design-system/file-name";

export interface ArchiveEntry {
  readonly file: File;
  /** Son nom dans l'archive. */
  readonly name: string;
}

/** Ce que Windows refuse dans un nom, et ce qui en ferait un chemin vers un autre dossier. */
const UNWRITABLE = /[/\\:*?"<>|]/g;

/** Un nom qui s'extrait partout. Le Mac sépare parfois une lettre de son accent : ils se recollent. */
function writableName(name: string): string {
  const writable = clampFileName(cleanFileName(name.normalize("NFC").replace(UNWRITABLE, "_")));
  // Rien que des points et des espaces : aucun nom, ou « .. », le dossier du dessus.
  return /[^.\s]/.test(writable) ? writable : "_";
}

/** Un disque de Mac ou de Windows confond « Rapport.pdf » et « rapport.pdf » : l'un effacerait l'autre. */
const onDisk = (name: string) => name.toLowerCase();

/**
 * Les fichiers et leur nom dans l'archive, tous différents : « rapport.pdf », puis
 * « rapport (2).pdf ». Un nom qui n'est porté qu'une fois ne change pas.
 */
export function archiveEntries(files: readonly File[]): ArchiveEntry[] {
  const wanted = files.map((file) => ({ file, name: writableName(file.name) }));
  const taken = new Set(wanted.map(({ name }) => onDisk(name)));
  const copies = new Map<string, number>();
  return wanted.map(({ file, name }) => {
    const last = copies.get(onDisk(name));
    if (last === undefined) {
      copies.set(onDisk(name), 1);
      return { file, name };
    }
    const [base, extension] = splitFileName(name);
    const numbered = (copy: number) => `${base} (${copy})${extension}`;
    let copy = last + 1;
    while (taken.has(onDisk(numbered(copy)))) copy += 1;
    copies.set(onDisk(name), copy);
    taken.add(onDisk(numbered(copy)));
    return { file, name: numbered(copy) };
  });
}
