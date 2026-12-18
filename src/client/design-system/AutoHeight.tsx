import { m } from "motion/react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "./cn";
import { EASE_OUT } from "./motion";

/**
 * Bloc dont la hauteur suit son contenu en glissant, au lieu de sauter.
 * Le débordement n'est masqué que pendant le mouvement, pour ne pas couper
 * les anneaux de focus ni les ombres du contenu.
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
      className={cn(moving && "overflow-hidden", className)}
    >
      <div ref={inner}>{children}</div>
    </m.div>
  );
}
