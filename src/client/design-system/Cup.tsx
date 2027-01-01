import { cn } from "./cn";
import { SealedOne } from "./Mark";

/**
 * Une tasse, dessinée comme la marque : l'anse du cadenas passe sur le côté, à la même épaisseur, et la
 * pastille dit « un café ». Une seule volute, d'ambre.
 */
export function Cup({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("shrink-0", className ?? "size-6")}>
      <path d="M9.6 4.6C8.1 3.3 11.1 2.1 9.6 .9" className="fill-none stroke-seal" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16.4 9.75H17.9A3.45 3.45 0 0 1 17.9 16.65H16.4" className="fill-none stroke-foreground" strokeWidth="2.91" />
      <path d="M1.2 8.4A2 2 0 0 1 3.2 6.4H16A2 2 0 0 1 18 8.4V13.6A8.4 8.4 0 0 1 1.2 13.6Z" className="fill-foreground" />
      <g transform="translate(-2.4 -2.48)">
        <SealedOne />
      </g>
    </svg>
  );
}
