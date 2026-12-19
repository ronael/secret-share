import { createStore, type Store } from "../../core/store";
import type { SealedPreview, SealPreviewFn } from "./usecases/seal-preview";

export interface DemoState {
  text: string;
  preview: SealedPreview | null;
  /** Augmente à chaque nouveau chiffrement, pour l'animer. */
  revision: number;
}

export interface DemoStore extends Store<DemoState> {
  setText(text: string): void;
  /** Premier chiffrement, à l'affichage de l'essai. */
  start(): void;
}

/** Longueur maximale de l'essai : de quoi voir que la taille chiffrée ne bouge pas. */
export const DEMO_MAX_CHARS = 2000;

export function createDemoStore(seal: SealPreviewFn, initialText = "Code de la porte : 4821B"): DemoStore {
  const store = createStore<DemoState>({ text: initialText, preview: null, revision: 0 });
  let latest = 0;

  async function run(text: string): Promise<void> {
    const ticket = ++latest;
    let preview: SealedPreview;
    try {
      preview = await seal(text);
    } catch {
      return;
    }
    // Seul le dernier texte saisi compte, même si un chiffrement plus ancien finit après.
    if (ticket !== latest) return;
    store.set((state) => ({ ...state, preview, revision: state.revision + 1 }));
  }

  return {
    ...store,
    setText(text) {
      const next = text.slice(0, DEMO_MAX_CHARS);
      store.set((state) => ({ ...state, text: next }));
      void run(next);
    },
    start() {
      if (store.get().preview === null) void run(store.get().text);
    },
  };
}
