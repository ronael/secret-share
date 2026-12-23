export interface MeterProps {
  readonly label: string;
  /** « 42 sur 3 000 ». */
  readonly text: string;
  /** De 0 à 1 ; null tant qu'on ne sait pas. */
  readonly share: number | null;
  readonly className?: string;
}

/** Une jauge sur l'encre : ce qui est pris, en ambre, sur ce qui est permis. */
export function Meter({ label, text, share, className }: MeterProps) {
  const filled = Math.min(share ?? 0, 1);
  // Un début se voit toujours : 0,1 % du plafond n'est pas rien.
  const drawn = filled === 0 ? 0 : Math.max(filled * 100, 1.5);
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="text-ink-muted">{label}</span>
        <span className="whitespace-nowrap tabular-nums">{text}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(filled * 100)}
        aria-valuetext={text}
        className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-[oklch(1_0_0/0.11)] forced-colors:outline"
      >
        <div
          style={{ translate: `${drawn - 100}% 0` }}
          className="absolute inset-0 rounded-full bg-seal transition-[translate] duration-280 ease-out starting:-translate-x-full motion-reduce:transition-none"
        />
      </div>
    </div>
  );
}
