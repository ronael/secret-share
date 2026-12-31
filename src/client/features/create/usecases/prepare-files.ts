/**
 * Préparer les fichiers avant de les chiffrer : chaque photo perd ce qu'elle dit sans le montrer, ou se redessine avec
 * son filigrane. Au moindre doute, rien ne part : la personne croirait avoir envoyé une photo nettoyée, ou marquée.
 */
import { expectUnchanged, firstSum } from "../checksum";
import { cleanedPhoto, type Obstacle, obstacleTo, type PhotoWishes, redrawnPhoto } from "../photo/leaving";
import { type PhotoReading, readPhoto } from "../photo/read-photo";
import { FileChangedError } from "../read-file";
import { tooHeavy } from "../usage";

/** Redessine une photo, avec ce texte en travers. */
export type StampPhoto = (photo: PhotoReading, text: string, signal?: AbortSignal) => Promise<Blob>;

export type PhotoProblem =
  | Obstacle
  /** Le filigrane n'a pas pu y être posé. */
  | "photo-not-stamped"
  /** Un filigrane est demandé, sans le texte qu'il doit porter. */
  | "watermark-empty"
  /** Redessinées, elles dépassent ce que prend le service. */
  | "stamped-too-large";

export class PhotoError extends Error {
  constructor(
    readonly problem: PhotoProblem,
    /** La photo en cause, telle qu'on l'a choisie. */
    readonly file: File,
  ) {
    super("Photo qui ne peut pas partir comme demandé");
    this.name = "PhotoError";
  }
}

async function stamped(file: File, reading: PhotoReading, text: string, stamp: StampPhoto, signal: AbortSignal | undefined): Promise<File> {
  try {
    const redrawn = redrawnPhoto(file, await stamp(reading, text, signal));
    // Un navigateur joint parfois ses propres notes à l'image qu'il produit : elle repasse par le même nettoyage.
    const result = await readPhoto(redrawn);
    const cleaned = result === null ? null : cleanedPhoto(redrawn, result);
    if (cleaned === null) throw new Error("L'image rendue ne se laisse pas nettoyer");
    return cleaned;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FileChangedError) throw error;
    // Un dessin échoue aussi parce que la photo a changé : c'est alors elle qu'il faut choisir de nouveau.
    await expectUnchanged(file, signal);
    throw new PhotoError("photo-not-stamped", file);
  }
}

/** Le fichier tel qu'il doit partir : lui-même, si ce n'est pas une photo ou si la personne n'y veut rien changer. */
async function prepared(file: File, reading: PhotoReading | null, wishes: PhotoWishes, stamp: StampPhoto, signal: AbortSignal | undefined): Promise<File> {
  if (reading === null) return file;
  if (wishes.watermark === "") throw new PhotoError("watermark-empty", file);
  const problem = obstacleTo(reading, wishes);
  if (problem !== null) throw new PhotoError(problem, file);
  if (wishes.watermark !== null) return stamped(file, reading, wishes.watermark, stamp, signal);
  return (wishes.cleaned ? cleanedPhoto(file, reading) : null) ?? file;
}

/** Les mêmes fichiers, dans le même ordre, prêts à partir. */
export async function prepareFiles(files: readonly File[], wishes: PhotoWishes, stamp: StampPhoto, signal?: AbortSignal): Promise<File[]> {
  const ready: File[] = [];
  // L'une après l'autre : redessiner une seule grande photo occupe déjà beaucoup de mémoire.
  for (const file of files) {
    signal?.throwIfAborted();
    const reading = await readPhoto(file);
    await expectUnchanged(file, signal);
    const leaving = await prepared(file, reading, wishes, stamp, signal);
    if (leaving !== file) {
      // Nettoyée, une photo se lit encore dans son fichier. Sa somme se prend pendant qu'il n'a pas changé : l'envoi s'y fie ensuite.
      await firstSum(leaving, signal);
      await expectUnchanged(file, signal);
    }
    ready.push(leaving);
    if (wishes.watermark !== null && tooHeavy(ready) !== null) throw new PhotoError("stamped-too-large", file);
  }
  signal?.throwIfAborted();
  return ready;
}
