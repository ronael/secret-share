import { cn } from "../../../client/design-system/cn";

export interface PlaceholderProps {
  /** `text` : dans une ligne, haute comme ses lettres. `block` : une surface entière. */
  readonly shape?: "text" | "block";
  readonly tone?: "paper" | "ink";
  /** Sa largeur (`text`) ou sa hauteur (`block`), celle de ce qui la remplacera. */
  readonly className: string;
}

const SHAPES = {
  text: "inline-block h-[0.72em] max-w-full rounded-[0.18em] align-baseline",
  block: "block w-full rounded-field",
};

/** La place d'une valeur qui arrive : elle garde sa taille, et respire doucement. */
export function Placeholder({ shape = "text", tone = "paper", className }: PlaceholderProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "animate-pulse motion-reduce:animate-none",
        SHAPES[shape],
        tone === "ink" ? "bg-[oklch(1_0_0/0.11)]" : "bg-[color-mix(in_oklab,var(--foreground)_8%,transparent)]",
        className,
      )}
    />
  );
}
