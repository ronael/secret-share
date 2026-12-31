import type { Bytes } from "../../../crypto";

/** Un fichier choisi, mais modifié, déplacé ou effacé depuis : ce qu'on en lirait n'est plus ce qui a été choisi. */
export class FileChangedError extends Error {
  readonly fileName: string;

  constructor(readonly file: File) {
    super("Fichier illisible depuis qu'il a été choisi");
    this.name = "FileChangedError";
    this.fileName = file.name;
  }
}

/** Les octets [start, end) d'un fichier choisi. */
export async function readSlice(file: File, start: number, end: number): Promise<Bytes> {
  let bytes: Bytes;
  try {
    bytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
  } catch (error) {
    // Le navigateur ne lit plus un fichier qui a bougé : « NotReadableError » ou « NotFoundError ».
    throw error instanceof DOMException ? new FileChangedError(file) : error;
  }
  if (bytes.length !== end - start) throw new FileChangedError(file);
  return bytes;
}
