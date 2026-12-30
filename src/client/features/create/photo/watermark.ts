/**
 * Un texte répété en travers d'une photo, en lignes penchées : où que l'on découpe, il en reste. Blanc bordé de
 * noir, il se voit sur une page comme sur un visage, et laisse lire ce qu'il recouvre.
 */
import { newSurface } from "./surface";

/** Penché : ni dans le sens de l'écriture, ni dans celui des bords d'un document. */
const ANGLE = -Math.PI / 6;
const OPACITY = 0.4;

/** La hauteur du texte, selon la surface : la même proportion sur une vignette et sur une grande photo. */
const sizeFor = (width: number, height: number) => Math.sqrt(width * height) / 26;
const MIN_SIZE = 10;
/** Un long texte rapetisse, pour tenir en entier dans cette part du petit côté. */
const FITS = 0.85;
/** Entre deux lignes, et entre deux textes d'une même ligne, en hauteurs de texte. */
const LINE = 3.4;
const GAP = 2.2;

const fontOf = (size: number) => `600 ${size}px system-ui, sans-serif`;

/** Le texte une seule fois, plein : c'est posé sur la photo qu'il devient transparent, bord et lettres ensemble. */
function stampOf(text: string, size: number, width: number): HTMLCanvasElement {
  const { canvas, context } = newSurface(width + size, size * 2);
  context.font = fontOf(size);
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = size / 7;
  context.strokeStyle = "#000";
  context.fillStyle = "#fff";
  context.strokeText(text, size / 2, size);
  context.fillText(text, size / 2, size);
  return canvas;
}

export function drawWatermark(context: CanvasRenderingContext2D, width: number, height: number, text: string): void {
  if (text === "") return;
  context.save();
  const wished = sizeFor(width, height);
  context.font = fontOf(wished);
  const shrunk = Math.min(1, (Math.min(width, height) * FITS) / context.measureText(text).width);
  const size = Math.max(MIN_SIZE, wished * shrunk);
  context.font = fontOf(size);
  const textWidth = context.measureText(text).width;
  const stamp = stampOf(text, size, textWidth);

  const step = textWidth + size * GAP;
  // Tournées, les lignes couvrent encore les quatre coins.
  const reach = Math.hypot(width, height) / 2;
  context.globalAlpha = OPACITY;
  context.translate(width / 2, height / 2);
  context.rotate(ANGLE);
  for (let y = -reach, shift = 0; y <= reach + size; y += size * LINE, shift = step / 2 - shift) {
    for (let x = -reach - shift; x <= reach; x += step) context.drawImage(stamp, x, y);
  }
  context.restore();
}
