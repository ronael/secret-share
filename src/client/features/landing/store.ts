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
  /** Vrai pour le texte de départ, dans l'une des langues : il peut alors suivre la langue choisie. */
  isSample(text: string): boolean;
}

/**
 * Longueur maximale d'un essai : une dizaine de pages. Même tout en accents ou en idéogrammes,
 * un tel texte tient dans `limits.textMaxBytes` : ce qu'on y colle se chiffre donc toujours.
 */
export const DEMO_MAX_CHARS = 20_000;

/** `samples` : le texte de départ dans chaque langue, celui de la langue de la page en premier. */
export function createDemoStore(seal: SealPreviewFn, samples: readonly string[]): DemoStore {
  const store = createStore<DemoState>({ text: samples[0] ?? "", preview: null, revision: 0 });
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
    isSample: (text) => samples.includes(text),
  };
}
