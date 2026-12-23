import { createStore, type Store } from "../../../../client/core/store";
import { type Problem, problemOf } from "../../core/problem";
import type { Erasure, SecretEraser } from "./ports";
import { findSecret } from "./usecases/find-secret";

export type ReportPhase =
  /** On attend un lien ; `unreadable` : ce qu'on a collé n'en contient pas. */
  | { readonly name: "waiting"; readonly unreadable: boolean }
  /** Un secret est reconnu : rien ne se passe avant qu'on le demande. */
  | { readonly name: "found"; readonly id: string; readonly erasing: boolean; readonly problem: Problem | null }
  | { readonly name: "done"; readonly id: string; readonly erasure: Erasure };

export interface ReportStore extends Store<ReportPhase> {
  /** Cherche un secret dans ce qui est collé ou écrit ; `finished` : on a fini d'écrire. */
  read(text: string, finished: boolean): void;
  erase(): Promise<void>;
  /** Repart d'un champ vide. */
  reset(): void;
}

const WAITING: ReportPhase = { name: "waiting", unreadable: false };

export function createReportStore(eraser: SecretEraser): ReportStore {
  const store = createStore<ReportPhase>(WAITING);
  return {
    ...store,
    read(text, finished) {
      // Seul l'identifiant est gardé : la clé du lien quitte la page avec le texte collé.
      const id = findSecret(text);
      if (id !== null) store.set({ name: "found", id, erasing: false, problem: null });
      else store.set({ name: "waiting", unreadable: finished && text.trim() !== "" });
    },
    async erase() {
      const phase = store.get();
      if (phase.name !== "found" || phase.erasing) return;
      store.set({ ...phase, erasing: true, problem: null });
      try {
        const erasure = await eraser.erase(phase.id);
        store.set({ name: "done", id: phase.id, erasure });
      } catch (error) {
        store.set({ ...phase, erasing: false, problem: problemOf(error) });
      }
    },
    reset() {
      const phase = store.get();
      if (phase.name !== "found" || !phase.erasing) store.set(WAITING);
    },
  };
}
