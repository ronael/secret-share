import { m } from "motion/react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "./cn";
import { EASE_OUT } from "./motion";

/**
 * Bloc dont la hauteur suit son contenu en glissant, au lieu de sauter.
 * Le débordement n'est coupé que pendant le mouvement, et seulement en hauteur,
 * pour ne pas rogner les anneaux de focus ni les ombres du contenu ; `clip` ne
 * fait pas du bloc une zone qui défile quand un champ y prend le focus.
 */
export function AutoHeight({ children, className }: { children: ReactNode; className?: string | undefined }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  const [moving, setMoving] = useState(false);

  useLayoutEffect(() => {
    const element = inner.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <m.div
      initial={false}
      animate={{ height }}
      transition={{ duration: 0.34, ease: EASE_OUT }}
      onAnimationStart={() => setMoving(true)}
      onAnimationComplete={() => setMoving(false)}
      className={cn(moving && "overflow-y-clip", className)}
    >
      <div ref={inner}>{children}</div>
    </m.div>
  );
}
