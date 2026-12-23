import { createStore, type Readable } from "../../../client/core/store";

/** Un état calculé à partir d'autres, et recalculé quand l'un d'eux change. Il vit autant que la page. */
export function derive<S>(from: readonly Readable<unknown>[], compute: () => S): Readable<S> {
  const store = createStore(compute());
  for (const source of from) source.subscribe(() => store.set(compute()));
  return store;
}
