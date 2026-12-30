/**
 * Redessiner une photo dans la page, droite, avec un texte en travers. Rien de ce qui l'accompagnait ne passe :
 * il n'en reste que des pixels.
 */
import type { StampPhoto } from "../usecases/prepare-files";
import type { PhotoReading } from "./read-photo";
import { newSurface, type Surface } from "./surface";
import { drawWatermark } from "./watermark";

/** Au-delà, un iPhone ne dessine plus rien, et ne le dit pas. */
const MAX_AREA = 16_000_000;
const QUALITY = 0.9;

/** L'aperçu : net sur un écran fin, et léger à redessiner à chaque lettre. */
const PREVIEW_SIDE = 1000;

/** Où vont la droite et le bas de l'image, pour chacun des huit sens que note un appareil. */
const TURNS: readonly (readonly [number, number, number, number])[] = [
  [1, 0, 0, 1],
  [-1, 0, 0, 1],
  [-1, 0, 0, -1],
  [1, 0, 0, -1],
  [0, 1, 1, 0],
  [0, 1, -1, 0],
  [0, -1, -1, 0],
  [0, -1, 1, 0],
];

/** Le mouvement qui met droite une image de cette taille ; elle garde son coin en haut à gauche de la surface. */
export function turnFor(orientation: number, width: number, height: number): [number, number, number, number, number, number] {
  const [a, b, c, d] = TURNS[orientation - 1] ?? [1, 0, 0, 1];
  return [a, b, c, d, (a < 0 ? width : 0) + (c < 0 ? height : 0), (b < 0 ? width : 0) + (d < 0 ? height : 0)];
}

/** Une photo ouverte, à dessiner droite, à la taille voulue. */
class OpenPhoto {
  readonly width: number;
  readonly height: number;

  private constructor(
    private readonly bitmap: ImageBitmap,
    private readonly orientation: number,
  ) {
    [this.width, this.height] = orientation > 4 ? [bitmap.height, bitmap.width] : [bitmap.width, bitmap.height];
  }

  static async from({ image, orientation }: PhotoReading): Promise<OpenPhoto> {
    return new OpenPhoto(await createImageBitmap(image), orientation);
  }

  /** Sur toute la surface, et sur du blanc : un JPEG n'a pas de transparence, et la rendrait noire. */
  drawOn({ canvas, context }: Surface): void {
    const [across, down] = this.orientation > 4 ? [canvas.height, canvas.width] : [canvas.width, canvas.height];
    context.save();
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.transform(...turnFor(this.orientation, across, down));
    context.drawImage(this.bitmap, 0, 0, across, down);
    context.restore();
  }

  close(): void {
    this.bitmap.close();
  }
}

/** Une copie droite et réduite, pour montrer le filigrane sans rouvrir la photo à chaque lettre. */
export async function smallCopy(photo: PhotoReading): Promise<HTMLCanvasElement> {
  const opened = await OpenPhoto.from(photo);
  try {
    const shrink = Math.min(1, PREVIEW_SIDE / Math.max(opened.width, opened.height));
    const copy = newSurface(opened.width * shrink, opened.height * shrink);
    opened.drawOn(copy);
    return copy.canvas;
  } finally {
    opened.close();
  }
}

/** De quoi relire le filigrane : assez grand pour que le plus long des textes s'y lise encore. */
const CHECK_SIDE = 1000;
/** Là où le texte change la photo d'au moins autant, sur 255, il doit se retrouver sur l'image rendue. */
const VISIBLE = 24;
/** Écart moyen toléré avec l'image attendue : le JPEG en laisse un peu ; une image vide ou brouillée, bien plus. */
const MAX_GAP = 24;

/**
 * L'image rendue est la photo, et le texte s'y voit : elle doit être bien plus près de ce qu'on a dessiné que de la
 * photo nue. Rien ne passe donc si un texte fait de caractères invisibles ne change rien, si le navigateur a oublié
 * d'écrire, ou si, réglé contre le pistage, il rend du bruit ou du blanc à la place d'un dessin.
 */
export function isMarked(bare: Uint8ClampedArray, drawn: Uint8ClampedArray, rendered: Uint8ClampedArray): boolean {
  let [asked, missing, total] = [0, 0, 0];
  for (let index = 0; index < drawn.length; index++) {
    const wanted = drawn[index] ?? 0;
    const change = Math.abs(wanted - (bare[index] ?? 0));
    const gap = Math.abs(wanted - (rendered[index] ?? 0));
    total += gap;
    if (change < VISIBLE) continue;
    asked += change;
    missing += gap;
  }
  return missing < asked / 2 && total / drawn.length < MAX_GAP;
}

/** Des vues réduites, toutes prises de la même façon : d'une vue à l'autre, il ne change que l'image. */
function viewer(width: number, height: number): (image: HTMLCanvasElement | ImageBitmap) => Uint8ClampedArray {
  const shrink = Math.min(1, CHECK_SIDE / Math.max(width, height));
  const { canvas, context } = newSurface(width * shrink, height * shrink);
  context.imageSmoothingQuality = "high";
  return (image) => {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  };
}

/** La photo, droite, et réduite s'il le faut pour qu'un téléphone la dessine. */
async function drawnPhoto(photo: PhotoReading, signal?: AbortSignal): Promise<Surface> {
  const opened = await OpenPhoto.from(photo);
  try {
    signal?.throwIfAborted();
    const shrink = Math.min(1, Math.sqrt(MAX_AREA / (opened.width * opened.height)));
    const surface = newSurface(opened.width * shrink, opened.height * shrink);
    opened.drawOn(surface);
    return surface;
  } finally {
    opened.close();
  }
}

/** Redessine la photo avec ce texte ; échoue plutôt que de rendre une image vide, brouillée ou sans filigrane. */
export const stampPhoto: StampPhoto = async (photo, text, signal) => {
  const { canvas, context } = await drawnPhoto(photo, signal);
  const view = viewer(canvas.width, canvas.height);
  const bare = view(canvas);
  drawWatermark(context, canvas.width, canvas.height, text);
  const drawn = view(canvas);
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  // Une surface vide rend sa mémoire tout de suite : la photo suivante en a besoin.
  canvas.width = 0;
  if (image === null) throw new Error("Ce navigateur n'a pas rendu l'image");
  const rendered = await createImageBitmap(image);
  try {
    if (!isMarked(bare, drawn, view(rendered))) throw new Error("L'image rendue n'est pas la photo, ou le texte ne s'y voit pas");
  } finally {
    rendered.close();
  }
  return image;
};
