import { cn } from "./cn";

/** La marque : une enveloppe dont les deux plis s'arrêtent autour d'un trou de serrure. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("size-7 shrink-0", className)}>
      <path d="M6 2H18Q24 2 24 8V16Q24 22 18 22H6Q0 22 0 16V8Q0 2 6 2Z" className="fill-seal" />
      <path
        d="M0 8Q0 6.5 .375 5.375L7.679 10.244A4.5 4.5 0 0 0 7.846 13.231ZM24 8Q24 6.5 23.625 5.375L16.321 10.244A4.5 4.5 0 0 1 16.154 13.231ZM10.75 13.95A2.75 2.75 0 1 1 13.25 13.95L14.1 17.55Q14.25 18.25 13.5 18.25H10.5Q9.75 18.25 9.9 17.55Z"
        className="fill-seal-foreground"
      />
    </svg>
  );
}
