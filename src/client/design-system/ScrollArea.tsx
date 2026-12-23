import { type ReactNode, useRef } from "react";
import { cn } from "./cn";
import { fadeClass, useScrollEdges } from "./use-scroll-edges";

export interface ScrollAreaProps {
  /** Nom du bloc, lu quand il défile : on peut alors y entrer au clavier. */
  label: string;
  className?: string | undefined;
  children: ReactNode;
}

/** Contenu qui défile dans une hauteur bornée, et le montre. */
export function ScrollArea({ label, className, children }: ScrollAreaProps) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(box, content);
  const scrolls = edges.above || edges.below;
  return (
    <div
      ref={box}
      {...(scrolls ? { role: "region", tabIndex: 0, "aria-label": label } : {})}
      className={cn("overflow-y-auto", fadeClass(edges), className)}
    >
      <div ref={content}>{children}</div>
    </div>
  );
}
