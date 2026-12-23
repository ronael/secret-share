import { cn } from "./cn";

/**
 * La marque : un œil fermé à clé, dont la pupille est un 1. Le cadenas garde le secret
 * jusqu'à son destinataire, le 1 dit qu'il ne se lit qu'une fois.
 * L'encre dessine l'anse et l'œil, l'ambre fait l'iris : seul, il serait trop pâle sur le papier.
 * public/favicon.svg en reprend le dessin, calé sur la grille de 16 pixels.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("shrink-0", className ?? "size-7")}>
      <path d="M4.97 11.593V7.03A7.03 7.03 0 0 1 19.03 7.03V11.593H16.12V7.03A4.12 4.12 0 0 0 7.88 7.03V11.593Z" className="fill-foreground" />
      <path
        d="M12 8.962C5.79 8.962 1.036 14.532 1.036 16.481C1.036 18.431 5.79 24 12 24C18.21 24 22.964 18.431 22.964 16.481C22.964 14.532 18.21 8.962 12 8.962Z"
        className="fill-foreground"
      />
      <circle cx="12" cy="16.481" r="5.633" className="fill-seal" />
      <path
        d="M11.635 12.577A1.418 1.418 0 0 1 13.905 13.712V19.25A1.418 1.418 0 0 1 11.068 19.25V17.255A.675 .675 0 0 0 10.282 16.589A1.27 1.27 0 0 1 9.311 14.321Z"
        className="fill-seal-foreground"
      />
    </svg>
  );
}
