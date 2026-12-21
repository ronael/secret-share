import type { ReactNode } from "react";
import { cn } from "./cn";

export interface SlabProps {
  children: ReactNode;
  /** « inset » : posé dans une carte, dont il suit l'arrondi, sans ombre à lui. */
  variant?: "window" | "inset";
  className?: string;
}

/** Le pli : une surface d'encre posée sur le papier, qui porte ce qui est scellé. */
export function Slab({ children, variant = "window", className }: SlabProps) {
  return (
    <div
      className={cn(
        "ink-surface relative isolate overflow-hidden",
        variant === "window" ? "rounded-window shadow-window" : "rounded-field",
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
