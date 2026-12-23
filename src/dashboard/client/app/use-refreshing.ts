import { useEffect } from "react";
import type { BoardStore } from "./store";

const LOOK_EVERY_MS = 10_000;

/** Tient le tableau à jour tant qu'on le regarde, dès qu'on y revient et dès que le réseau revient. Une page cachée ne demande rien. */
export function useRefreshing(store: BoardStore): void {
  useEffect(() => {
    const look = () => {
      if (!document.hidden) store.refreshDue();
    };
    const reconnect = () => {
      if (!document.hidden) void store.refresh();
    };
    look();
    const timer = setInterval(look, LOOK_EVERY_MS);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", reconnect);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", reconnect);
    };
  }, [store]);
}
