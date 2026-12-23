import { useEffect, useRef, useState } from "react";
import { cn } from "../../../client/design-system/cn";
import { DrawnCheck } from "../../../client/design-system/DrawnCheck";
import { Icon } from "../../../client/design-system/Icon";
import { Swap } from "../../../client/design-system/Swap";

type Phase = "idle" | "busy" | "done";

export interface RefreshButtonProps {
  /** Rend vrai si tout a répondu : la coche ne se montre qu'alors. */
  readonly onRefresh: () => Promise<boolean>;
  /** Ce que dit le bouton à chaque étape, pour les lecteurs d'écran et au survol. */
  readonly labels: Readonly<Record<Phase, string>>;
}

const TURN_MS = 720;
/** Le temps de voir la coche. */
const DONE_MS = 1600;

/** Fait tourner les flèches jusqu'à ce qu'on l'arrête ; elles finissent leur tour et se posent droites. */
function spin(element: Element): () => Promise<unknown> {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => Promise.resolve();
  const turning = element.animate([{ rotate: "0deg" }, { rotate: "360deg" }], { duration: TURN_MS, iterations: Number.POSITIVE_INFINITY });
  return () => {
    const turns = turning.effect?.getComputedTiming().currentIteration ?? 0;
    turning.effect?.updateTiming({ iterations: turns + 1 });
    return turning.finished;
  };
}

/** Redemande tout : les flèches tournent pendant l'attente, puis une coche dit que c'est fait. */
export function RefreshButton({ onRefresh, labels }: RefreshButtonProps) {
  const arrows = useRef<HTMLSpanElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");

  useEffect(() => {
    if (phase !== "done") return;
    const timer = setTimeout(() => setPhase("idle"), DONE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  async function refresh(): Promise<void> {
    if (phase === "busy" || arrows.current === null) return;
    setPhase("busy");
    const settle = spin(arrows.current);
    // Une réponse trop rapide pour être vue laisserait croire que rien ne s'est passé.
    const [answered] = await Promise.all([onRefresh(), new Promise((resolve) => setTimeout(resolve, TURN_MS))]);
    await settle();
    setPhase(answered ? "done" : "idle");
  }

  return (
    <button
      type="button"
      onClick={() => void refresh()}
      aria-label={labels[phase]}
      title={labels[phase]}
      aria-busy={phase === "busy"}
      aria-disabled={phase === "busy" || undefined}
      className={cn(
        "touch-target relative grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-[background-color,color,scale] duration-150 ease-out",
        "hover:bg-muted hover:text-foreground active:scale-[0.94] motion-reduce:active:scale-100",
        phase === "busy" && "active:scale-100 motion-reduce:opacity-60",
      )}
    >
      <Swap
        showAlt={phase === "done"}
        main={
          <span ref={arrows} className="grid">
            <Icon name="retry" className="size-[1.125rem]" />
          </span>
        }
        alt={<DrawnCheck drawn={phase === "done"} className="size-[1.125rem] text-foreground" />}
      />
    </button>
  );
}
