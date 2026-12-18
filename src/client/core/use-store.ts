import { useSyncExternalStore } from "react";
import type { Store } from "./store";

/** L'état courant d'un store ; le composant se redessine à chaque changement. */
export function useStore<S>(store: Store<S>): S {
  return useSyncExternalStore(
    (onChange) => store.subscribe(() => onChange()),
    store.get,
    store.get,
  );
}
