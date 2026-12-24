import type { ReactNode } from "react";

export interface ShareBarProps {
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** La part, écrite : « 82 % ». */
  readonly detail: string;
  /** De 0 à 1. */
  readonly share: number;
}

/** Une part d'un tout, dans une liste de définitions : son nom, son nombre, et sa barre dessous. */
export function ShareBar({ label, value, detail, share }: ShareBarProps) {
  // Une part infime garde un trait visible ; une part nulle n'en a pas.
  const drawn = share === 0 ? 0 : Math.max(share * 100, 1);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <dt>{label}</dt>
        <dd className="flex shrink-0 items-baseline gap-3 tabular-nums">
          <span className="font-medium">{value}</span>
          <span className="min-w-[5ch] text-right text-sm text-muted-foreground">{detail}</span>
        </dd>
      </div>
      <div aria-hidden="true" className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          style={{ translate: `${drawn - 100}% 0` }}
          className="absolute inset-0 rounded-full bg-bar transition-[translate] duration-280 ease-out starting:-translate-x-full motion-reduce:transition-none"
        />
      </div>
    </div>
  );
}
