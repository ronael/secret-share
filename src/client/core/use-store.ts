import { useSyncExternalStore } from "react";
import type { Readable } from "./store";

/** L'état courant d'un store ; le composant se redessine à chaque changement. */
export function useStore<S>(store: Readable<S>): S {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
