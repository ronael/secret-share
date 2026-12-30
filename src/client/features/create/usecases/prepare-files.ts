/**
 * Préparer les photos avant de les chiffrer : chacune perd ce qu'elle dit sans le montrer, ou se redessine avec
 * son filigrane. Au moindre doute, rien ne part : la personne croirait avoir envoyé une photo nettoyée, ou marquée.
 */
import { cleanedPhoto, type PhotoWishes, redrawnPhoto } from "../photo/leaving";
import { type PhotoReading, readPhoto } from "../photo/read-photo";
import { FileChangedError } from "../read-file";
import { tooHeavy } from "../usage";
import { checksum } from "../zip";

/** Redessine une photo, avec ce texte en travers. */
export type StampPhoto = (photo: PhotoReading, text: string, signal?: AbortSignal) => Promise<Blob>;

export type PhotoProblem =
  /** On n'a pas su retirer ce qu'elle dit sans le montrer. */
  | "photo-not-cleaned"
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

function clean(file: File, reading: PhotoReading): File {
  const cleaned = cleanedPhoto(file, reading);
  if (cleaned === null) throw new PhotoError("photo-not-cleaned", file);
  return cleaned;
}

async function stamped(file: File, reading: PhotoReading, text: string, stamp: StampPhoto, signal: AbortSignal | undefined): Promise<File> {
  try {
    const redrawn = redrawnPhoto(file, await stamp(reading, text, signal));
    // Un navigateur joint parfois ses propres notes à l'image qu'il produit : elle repasse par le même nettoyage.
    const result = await readPhoto(redrawn);
    return clean(redrawn, result ?? { ...reading, cleaned: null });
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FileChangedError) throw error;
    throw new PhotoError("photo-not-stamped", file);
  }
}

/** Les mêmes fichiers, dans le même ordre, prêts à partir. */
export async function prepareFiles(files: readonly File[], { cleaned, watermark }: PhotoWishes, stamp: StampPhoto, signal?: AbortSignal): Promise<File[]> {
  if (!cleaned && watermark === null) return [...files];
  const ready: File[] = [];
  // L'une après l'autre : redessiner une seule grande photo occupe déjà beaucoup de mémoire.
  for (const file of files) {
    signal?.throwIfAborted();
    const reading = await readPhoto(file);
    if (reading === null) {
      ready.push(file);
      continue;
    }
    if (watermark === "") throw new PhotoError("watermark-empty", file);
    // Réenregistrée depuis, elle ne porte plus ce qu'on y a lu. Des navigateurs refusent alors de la relire ; Firefox, lui, n'en dit rien.
    if ((await checksum(file, signal)) !== reading.sum) throw new FileChangedError(file);
    ready.push(watermark === null ? clean(file, reading) : await stamped(file, reading, watermark, stamp, signal));
    if (watermark !== null && tooHeavy(ready) !== null) throw new PhotoError("stamped-too-large", file);
  }
  signal?.throwIfAborted();
  return ready;
}
