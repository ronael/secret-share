import { type ReactNode, useEffect, useRef } from "react";
import { bringIntoView } from "./bring-into-view";
import { cn } from "./cn";

export interface HeadingProps {
  /** Le titre, en encre. */
  lead: ReactNode;
  /** Sa suite, plus claire, sur sa propre ligne : la fin de la phrase, ou ce que l'état change pour la personne. */
  soft?: ReactNode;
  level?: 1 | 2;
  size?: "display" | "title" | "heading" | "card";
  /** Prendre le focus à l'apparition : un lecteur d'écran annonce alors le nouvel état. */
  focusOnMount?: boolean;
  /** Sur une surface d'encre, les deux tons s'inversent. */
  tone?: "paper" | "ink";
  id?: string;
  className?: string;
}

const SIZES = { display: "text-display", title: "text-title", heading: "text-heading", card: "text-card-title" } as const;

/**
 * Un titre, et sa suite en plus clair quand il en a une. Une page n'en aligne pas plusieurs à deux
 * tons : répété de section en section, ce rythme sonne comme une réclame.
 */
export function Heading({ lead, soft, level = 1, size = "title", focusOnMount = false, tone = "paper", id, className }: HeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Seulement à l'apparition : un changement de la prop ensuite ne vole pas le focus.
  const focusAtMount = useRef(focusOnMount);
  useEffect(() => {
    const element = ref.current;
    if (!focusAtMount.current || element === null) return;
    element.focus({ preventScroll: true });
    return bringIntoView(element);
  }, []);
  const Tag = level === 1 ? "h1" : "h2";
  const part = "block text-balance";
  return (
    <Tag ref={ref} id={id} tabIndex={-1} className={cn(SIZES[size], "scroll-mt-8 outline-none", className)}>
      <span className={cn(part, tone === "ink" ? "text-ink-foreground" : "text-foreground")}>{lead}</span>
      {soft === undefined ? null : (
        <>
          {" "}
          <span className={cn(part, tone === "ink" ? "text-ink-muted" : "text-soft")}>{soft}</span>
        </>
      )}
    </Tag>
  );
}
