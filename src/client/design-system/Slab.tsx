import type { ReactNode } from "react";
import { cn } from "./cn";

/** Le pli : une surface d'encre posée sur le papier, qui porte ce qui est scellé. */
export function Slab({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "ink-surface relative isolate overflow-hidden rounded-window shadow-window",
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
