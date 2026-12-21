import { cn } from "./cn";

/**
 * La marque : un œil dont la pupille est un 1, parce qu'un secret ne se lit qu'une fois.
 * L'encre dessine l'œil et l'ambre fait l'iris : seul, il serait trop pâle sur le papier.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("shrink-0", className ?? "size-7")}>
      <path
        d="M12 3C6.72 3 2.7 7.044 .54 10.38C.18 10.936 0 11.468 0 12C0 12.532 .18 13.064 .54 13.62C2.7 16.956 6.72 21 12 21C17.28 21 21.3 16.956 23.46 13.62C23.82 13.064 24 12.532 24 12C24 11.468 23.82 10.936 23.46 10.38C21.3 7.044 17.28 3 12 3Z"
        className="fill-foreground"
      />
      <circle cx="12" cy="12" r="6.6" className="fill-seal" />
      <path
        d="M11.595 7.665A1.575 1.575 0 0 1 14.115 8.925V15.075A1.575 1.575 0 0 1 10.965 15.075V12.859A0.75 0.75 0 0 0 10.092 12.12A1.41 1.41 0 0 1 9.014 9.601Z"
        className="fill-seal-foreground"
      />
    </svg>
  );
}
