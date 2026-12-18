import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "./cn";

export interface HeadingProps {
  /** Première phrase, en encre. */
  lead: ReactNode;
  /** Seconde phrase, plus claire, qui prolonge la première. */
  soft: ReactNode;
  level?: 1 | 2;
  size?: "display" | "title" | "heading";
  /**
   * « stack » : chaque phrase commence sa propre ligne, ce qui évite de laisser
   * un article en fin de ligne. « flow » : la seconde suit la première, pour
   * les titres courts.
   */
  layout?: "stack" | "flow";
  /** Prendre le focus à l'apparition : un lecteur d'écran annonce alors le nouvel état. */
  focusOnMount?: boolean;
  /** Sur une surface d'encre, les deux tons s'inversent. */
  tone?: "paper" | "ink";
  id?: string;
  className?: string;
}

const SIZES = { display: "text-display", title: "text-title", heading: "text-heading" } as const;

/** Titre en deux tons : une phrase qui affirme, une seconde qui nuance. */
export function Heading({ lead, soft, level = 1, size = "title", layout = "stack", focusOnMount = false, tone = "paper", id, className }: HeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Seulement à l'apparition : un changement de la prop ensuite ne vole pas le focus.
  const focusAtMount = useRef(focusOnMount);
  useEffect(() => {
    const element = ref.current;
    if (!focusAtMount.current || element === null) return;
    element.focus({ preventScroll: true });
    const { top } = element.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight * 0.6) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  }, []);
  const Tag = level === 1 ? "h1" : "h2";
  const part = layout === "stack" ? "block text-balance" : undefined;
  return (
    <Tag ref={ref} id={id} tabIndex={-1} className={cn(SIZES[size], "scroll-mt-8 outline-none", layout === "flow" && "text-balance", className)}>
      <span className={cn(part, tone === "ink" ? "text-ink-foreground" : "text-foreground")}>{lead}</span>
      {layout === "flow" ? " " : null}
      <span className={cn(part, tone === "ink" ? "text-ink-muted" : "text-soft")}>{soft}</span>
    </Tag>
  );
}
