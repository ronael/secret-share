/** Petit store observable : l'état d'un écran, ses changements, ses abonnés. */
export interface Store<S> {
  get(): S;
  set(next: S | ((current: S) => S)): void;
  subscribe(listener: (state: S, previous: S) => void): () => void;
}

/** Un état qu'on lit et qu'on suit, sans pouvoir le changer. */
export type Readable<S> = Pick<Store<S>, "get" | "subscribe">;

export function createStore<S>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<(state: S, previous: S) => void>();
  return {
    get: () => state,
    set(next) {
      const previous = state;
      state = typeof next === "function" ? (next as (current: S) => S)(state) : next;
      if (state !== previous) for (const listener of listeners) listener(state, previous);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
