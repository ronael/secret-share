import type { DemoStore } from "./store";

/** Un signal sans contenu : « quelque chose vient d'être chiffré ». Le fond du haut de page y répond. */
export interface Pulse {
  subscribe(listener: () => void): () => void;
}

/** Dans l'essai, chaque nouveau chiffré, sauf le tout premier, fait partir une onde. */
export function demoPulse(demo: DemoStore): Pulse {
  return {
    subscribe(listener) {
      return demo.subscribe((state, previous) => {
        if (state.revision !== previous.revision && previous.revision !== 0) listener();
      });
    },
  };
}
