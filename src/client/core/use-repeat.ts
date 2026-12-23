import { useEffect } from "react";
import { repeat } from "./repeat";

/** Refait `task` de temps en temps, tant que `active` et que la page est à l'écran ; au retour, plus souvent de nouveau. */
export function useRepeat(active: boolean, task: () => Promise<void>): void {
  useEffect(() => {
    if (!active) return;
    let stop: (() => void) | null = null;
    const follow = () => {
      stop?.();
      stop = document.hidden ? null : repeat(task);
    };
    follow();
    document.addEventListener("visibilitychange", follow);
    return () => {
      stop?.();
      document.removeEventListener("visibilitychange", follow);
    };
  }, [active, task]);
}
