import { CryptoError, type DecryptedFile, type FileHeader } from "../../../crypto";
import { ApiError } from "../../core/http";
import { createStore, type Store } from "../../core/store";
import type { UnsealedSecret } from "./usecases/open-secret";

export type SealedProblem = "passphrase-required" | "bad-passphrase" | "network";

export type OpenPhase =
  | { name: "sealed"; problem: SealedProblem | null; attemptsLeft: number | null }
  | { name: "opening" }
  | { name: "text"; text: string }
  | { name: "file-downloading"; size: number; received: number; header: FileHeader | null }
  | { name: "file-failed"; header: FileHeader | null }
  | { name: "file-ready"; file: DecryptedFile }
  | { name: "gone"; reason: "already-opened" | "too-many-attempts" }
  | { name: "corrupt" }
  | { name: "invalid-link" };

export interface OpenState {
  hasPassphrase: boolean;
  passphrase: string;
  phase: OpenPhase;
}

export interface OpenStore extends Store<OpenState> {
  setPassphrase(passphrase: string): void;
  open(): Promise<void>;
  retryDownload(): Promise<void>;
}

export type UnsealFn = (passphrase: string | null) => Promise<UnsealedSecret>;

/** `unseal` null : le lien est invalide, rien ne peut être ouvert. */
export function createOpenStore(unseal: UnsealFn | null, hasPassphrase: boolean): OpenStore {
  const store = createStore<OpenState>({
    hasPassphrase,
    passphrase: "",
    phase: unseal === null ? { name: "invalid-link" } : { name: "sealed", problem: null, attemptsLeft: null },
  });
  let pendingFile: Extract<UnsealedSecret, { kind: "file" }> | null = null;

  async function download(file: Extract<UnsealedSecret, { kind: "file" }>): Promise<void> {
    pendingFile = file;
    store.set((state) => ({ ...state, phase: { name: "file-downloading", size: file.size, received: 0, header: null } }));
    let lastShown = 0;
    try {
      const result = await file.download((received, header) => {
        // Une mise à jour par point de pourcentage suffit à l'affichage.
        if (received - lastShown < file.size / 100 && received < file.size) return;
        lastShown = received;
        store.set((state) => ({ ...state, phase: { name: "file-downloading", size: file.size, received, header } }));
      });
      pendingFile = null;
      store.set((state) => ({ ...state, phase: { name: "file-ready", file: result } }));
    } catch (error) {
      if (error instanceof CryptoError) {
        pendingFile = null;
        store.set((state) => ({ ...state, phase: { name: "corrupt" } }));
      } else if (error instanceof ApiError && error.code === "gone") {
        pendingFile = null;
        store.set((state) => ({ ...state, phase: { name: "gone", reason: "already-opened" } }));
      } else {
        const phase = store.get().phase;
        const header = phase.name === "file-downloading" ? phase.header : null;
        store.set((state) => ({ ...state, phase: { name: "file-failed", header } }));
      }
    }
  }

  return {
    ...store,
    setPassphrase(passphrase) {
      const { phase } = store.get();
      if (phase.name !== "sealed") return;
      const problem = phase.problem === "passphrase-required" ? null : phase.problem;
      store.set((state) => ({ ...state, passphrase, phase: { ...phase, problem } }));
    },

    async open() {
      const state = store.get();
      if (state.phase.name !== "sealed" || unseal === null) return;
      if (state.hasPassphrase && state.passphrase === "") {
        store.set({ ...state, phase: { ...state.phase, problem: "passphrase-required" } });
        return;
      }
      store.set({ ...state, phase: { name: "opening" } });
      let unsealed: UnsealedSecret;
      try {
        unsealed = await unseal(state.hasPassphrase ? state.passphrase : null);
      } catch (error) {
        let phase: OpenPhase;
        if (error instanceof ApiError && error.code === "gone") {
          phase = { name: "gone", reason: "already-opened" };
        } else if (error instanceof ApiError && error.code === "bad-token") {
          phase =
            error.attemptsLeft === 0
              ? { name: "gone", reason: "too-many-attempts" }
              : { name: "sealed", problem: "bad-passphrase", attemptsLeft: error.attemptsLeft };
        } else if (error instanceof CryptoError) {
          phase = { name: "corrupt" };
        } else {
          phase = { name: "sealed", problem: "network", attemptsLeft: null };
        }
        store.set((current) => ({ ...current, phase }));
        return;
      }
      // La phrase de passe ne sert plus : on l'oublie.
      store.set((current) => ({ ...current, passphrase: "" }));
      if (unsealed.kind === "text") {
        store.set((current) => ({ ...current, phase: { name: "text", text: unsealed.text } }));
      } else {
        await download(unsealed);
      }
    },

    async retryDownload() {
      if (store.get().phase.name === "file-failed" && pendingFile !== null) await download(pendingFile);
    },
  };
}
