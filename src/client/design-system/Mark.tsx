import { cn } from "./cn";

/** La marque : un cachet de cire sur le rabat d'un pli. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("size-7 shrink-0", className)}>
      <circle cx="12" cy="12" r="11" className="fill-seal" />
      <path
        d="M7 9.8l5 3.6 5-3.6"
        fill="none"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-seal-foreground"
      />
    </svg>
  );
}
