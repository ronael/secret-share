/**
 * Les fichiers choisis, tels qu'ils partiront : c'est eux que la liste nomme et pèse. Une photo y perd ce
 * qu'elle disait sans le montrer, jusque dans son nom ; avec un filigrane, elle est redessinée.
 */
import { splitFileName } from "../../../design-system/file-name";
import { archiveEntries } from "../archive-entries";
import type { Clue, PhotoReading } from "./read-photo";
import { undatedName } from "./undated-name";

/** Les fichiers choisis que la page a déjà lus ; null : ce n'est pas une photo. */
export type Photos = ReadonlyMap<File, PhotoReading | null>;

/** Ce que la personne veut pour ses photos. */
export interface PhotoWishes {
  /** Qu'elles ne disent rien de plus que ce qu'elles montrent. */
  readonly cleaned: boolean;
  /** Un texte en travers de chacune ; null : aucun. */
  readonly watermark: string | null;
}

/** La photo sans ce qu'elle ne montre pas ; null si l'on n'a pas su la lire. */
export function cleanedPhoto(file: File, { cleaned }: PhotoReading): File | null {
  if (cleaned === null) return null;
  const name = undatedName(file.name);
  return cleaned === file && name === file.name ? file : new File([cleaned], name, { type: file.type });
}

/** La photo redessinée : toujours un JPEG, quel que soit le format d'avant. */
export function redrawnPhoto(file: File, image: Blob): File {
  const [base] = splitFileName(undatedName(file.name));
  return new File([image], `${base}.jpg`, { type: "image/jpeg" });
}

/** Chaque fichier à sa place, tel qu'il partira. Redessinée, une photo ne pèse plus tout à fait ce que dit la liste. */
export function leavingFiles(files: readonly File[], photos: Photos, { cleaned, watermark }: PhotoWishes): File[] {
  return files.map((file) => {
    const reading = photos.get(file) ?? null;
    if (reading === null) return file;
    if (watermark !== null) return redrawnPhoto(file, file);
    return (cleaned ? cleanedPhoto(file, reading) : null) ?? file;
  });
}

/** Le nom de chacun à l'écran, tel qu'il partira : à plusieurs, celui qu'il aura dans l'archive. */
export function shownNames(leaving: readonly File[]): string[] {
  return leaving.length > 1 ? archiveEntries(leaving).map((entry) => entry.name) : leaving.map((file) => file.name);
}

/** Ce qui empêche une photo de partir comme demandé. */
export type Obstacle =
  /** On n'a pas su retirer ce qu'elle dit sans le montrer. */
  | "photo-not-cleaned"
  /** Un recadrage n'a fait que cacher une partie de l'image, que le fichier contient encore. */
  | "photo-hides-part";

/** Ce qui retient celle-ci, d'après ce qu'on en a lu. */
export function obstacleTo({ cleaned, hidesPart }: PhotoReading, wishes: PhotoWishes): Obstacle | null {
  if (!wishes.cleaned && wishes.watermark === null) return null;
  // Même redessinée : Chrome y remontre parfois la partie cachée.
  if (hidesPart) return "photo-hides-part";
  // Redessinée, elle ne garde rien de ce qu'on n'a pas su lire.
  return cleaned === null && wishes.watermark === null ? "photo-not-cleaned" : null;
}

/** La première photo retenue, et pourquoi. */
export function heldPhoto(files: readonly File[], photos: Photos, wishes: PhotoWishes): { readonly file: File; readonly problem: Obstacle } | undefined {
  for (const file of files) {
    const reading = photos.get(file) ?? null;
    const problem = reading === null ? null : obstacleTo(reading, wishes);
    if (problem !== null) return { file, problem };
  }
  return undefined;
}

export interface PhotosTell {
  /** Combien de photos, combien en disent plus qu'elles ne montrent, ou peut-être, et combien de fichiers d'une autre sorte. */
  readonly photos: number;
  readonly telling: number;
  readonly others: number;
  /** Ce qu'elles disent. Rien, quand on n'a su lire aucune de celles qui comptent. */
  readonly clues: ReadonlySet<Clue>;
}

/** Ce que disent les photos choisies, pour l'annoncer avant qu'elles ne partent. */
export function whatPhotosTell(files: readonly File[], photos: Photos): PhotosTell {
  const clues = new Set<Clue>();
  let known = 0;
  let telling = 0;
  let others = 0;
  for (const file of files) {
    const reading = photos.get(file);
    // Pas encore lu, on ne sait pas de quelle sorte il est : dire qu'il partira tel quel serait peut-être faux.
    if (reading === undefined) continue;
    if (reading === null) {
      others += 1;
      continue;
    }
    known += 1;
    const own = new Set(reading.clues);
    if (undatedName(file.name) !== file.name) own.add("date");
    if (own.size > 0 || reading.cleaned === null) telling += 1;
    for (const clue of own) clues.add(clue);
  }
  return { photos: known, telling, others, clues };
}
