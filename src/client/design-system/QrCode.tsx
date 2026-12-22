import { useMemo } from "react";
import { cn } from "./cn";
import { qrMatrix } from "./qr-matrix";

/** La marge claire que demande la norme, en cases : sans elle, un téléphone ne trouve pas le code. */
const MARGIN = 4;

export interface QrCodeProps {
  /** 180 octets au plus ; au-delà, rien ne s'affiche. */
  text: string;
  /** Ce qu'est ce code, pour qui ne le voit pas. */
  label: string;
  className?: string;
}

/**
 * Un texte à scanner. Sombre sur clair dans les deux thèmes : bien des téléphones ne lisent pas
 * l'inverse. Chaque rangée est tracée d'un trait par suite de cases sombres.
 */
export function QrCode({ text, label, className }: QrCodeProps) {
  const rows = useMemo(() => qrMatrix(text), [text]);
  if (rows === null) return null;
  const side = rows.length + 2 * MARGIN;
  const path = rows.flatMap((row, y) => [...row.matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`)).join("");
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-MARGIN} ${-MARGIN} ${side} ${side}`}
      shapeRendering="crispEdges"
      className={cn("aspect-square bg-ink-foreground text-ink", className)}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
