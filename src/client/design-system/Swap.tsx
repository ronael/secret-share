import type { ReactNode } from "react";
import { cn } from "./cn";

const FACE =
  "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-[opacity,filter,translate] duration-200 ease-out motion-reduce:transition-opacity";
/** Celle qui arrive attend que l'autre se soit un peu effacée : deux libellés ne se lisent jamais ensemble. */
const SHOWN = "delay-[60ms]";
/** Face cachée : invisible, et ses animations CSS (le spinner d'un bouton au repos) s'arrêtent de tourner. */
const HIDDEN = "pointer-events-none opacity-0 blur-[3px] [&_*]:[animation-play-state:paused]";

/**
 * Deux contenus dans la même case : l'un s'efface (flou, léger glissement)
 * pendant que l'autre apparaît. La case garde la taille du plus grand, donc
 * rien ne bouge autour. Seul le contenu visible est lu par les lecteurs d'écran.
 */
export function Swap({
  showAlt,
  main,
  alt,
  align = "center",
}: {
  showAlt: boolean;
  main: ReactNode;
  alt: ReactNode;
  /** « start » : pour un libellé aligné à gauche dans du texte. */
  align?: "center" | "start";
}) {
  return (
    <span className={cn("grid items-center", align === "center" ? "justify-items-center" : "justify-items-start")}>
      <span aria-hidden={showAlt || undefined} className={cn(FACE, showAlt ? cn(HIDDEN, "-translate-y-1") : SHOWN)}>
        {main}
      </span>
      <span aria-hidden={!showAlt || undefined} className={cn(FACE, showAlt ? SHOWN : cn(HIDDEN, "translate-y-1"))}>
        {alt}
      </span>
    </span>
  );
}
