import { type RefObject, useLayoutEffect, useState } from "react";

/** En deçà, un arrondi de mesure passerait pour du contenu caché. */
const SLACK = 2;

export interface ScrollEdges {
  above: boolean;
  below: boolean;
}

/**
 * De quels côtés un bloc qui défile continue. À relire quand il défile, quand il change de
 * taille, ou quand son contenu change : `content` s'il est mesurable, sinon `revision`.
 */
export function useScrollEdges(box: RefObject<HTMLElement | null>, content?: RefObject<HTMLElement | null>, revision?: unknown): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>({ above: false, below: false });
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const measure = () => {
      const above = element.scrollTop > SLACK;
      const below = element.scrollTop + element.clientHeight < element.scrollHeight - SLACK;
      setEdges((current) => (current.above === above && current.below === below ? current : { above, below }));
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (content?.current) observer.observe(content.current);
    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [box, content, revision]);
  return edges;
}

/** Le bloc s'estompe du côté où il continue : beaucoup de systèmes cachent la barre de défilement. */
export function fadeClass({ above, below }: ScrollEdges): string {
  return `fade-edges ${above ? "[--fade-top:2rem]" : ""} ${below ? "[--fade-bottom:3rem]" : ""}`;
}
