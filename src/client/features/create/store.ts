import { CryptoError, textByteLength } from "../../../crypto";
import { projectConfig } from "../../../project/config/index";
import { ApiError, isAbort } from "../../core/http";
import { createStore, type Store } from "../../core/store";
import type { CreatedSecret, CreateOptions, SecretContent } from "./usecases/create-secret";

export type CreateMode = "text" | "file";

export type CreateProblem =
  | "empty"
  | "text-too-long"
  | "file-too-large"
  | "session-expired"
  | "network"
  | "server";

export type CreatePhase =
  | { name: "editing"; problem: CreateProblem | null }
  /** `progress` null : durée inconnue (texte, ou fichier en un seul morceau). */
  | { name: "working"; progress: number | null }
  | { name: "done"; result: CreatedSecret };

export interface CreateState {
  mode: CreateMode;
  text: string;
  file: File | null;
  ttlSeconds: number;
  passphrase: string;
  phase: CreatePhase;
}

export interface CreateStore extends Store<CreateState> {
  setMode(mode: CreateMode): void;
  setText(text: string): void;
  setFile(file: File | null): void;
  setTtl(seconds: number): void;
  setPassphrase(passphrase: string): void;
  submit(): Promise<void>;
  cancel(): void;
  startOver(): void;
}

export type CreateSecretFn = (content: SecretContent, options: Omit<CreateOptions, "origin">) => Promise<CreatedSecret>;

function initialState(): CreateState {
  return {
    mode: "text",
    text: "",
    file: null,
    ttlSeconds: projectConfig.ttl.defaultSeconds,
    passphrase: "",
    phase: { name: "editing", problem: null },
  };
}

function problemFor(error: unknown, mode: CreateMode): CreateProblem {
  if (error instanceof CryptoError && error.code === "too-large") {
    return mode === "text" ? "text-too-long" : "file-too-large";
  }
  if (error instanceof ApiError) {
    if (error.code === "session-expired" || error.code === "unauthorized") return "session-expired";
    if (error.code === "too-large") return mode === "text" ? "text-too-long" : "file-too-large";
    if (error.code === "network") return "network";
  }
  return "server";
}

/** Le problème signalé disparaît dès qu'on corrige ce qui le causait. */
function clearProblem(state: CreateState): CreatePhase {
  return state.phase.name === "editing" && state.phase.problem !== null ? { name: "editing", problem: null } : state.phase;
}

export function createCreateStore(createSecret: CreateSecretFn): CreateStore {
  const store = createStore<CreateState>(initialState());
  let controller: AbortController | null = null;

  const editable = () => store.get().phase.name === "editing";

  return {
    ...store,
    setMode(mode) {
      if (editable()) store.set((state) => ({ ...state, mode, phase: clearProblem(state) }));
    },
    setText(text) {
      if (editable()) store.set((state) => ({ ...state, text, phase: clearProblem(state) }));
    },
    setFile(file) {
      if (editable()) store.set((state) => ({ ...state, file, phase: clearProblem(state) }));
    },
    setTtl(ttlSeconds) {
      if (editable() && (projectConfig.ttl.optionsSeconds as readonly number[]).includes(ttlSeconds)) {
        store.set((state) => ({ ...state, ttlSeconds }));
      }
    },
    setPassphrase(passphrase) {
      if (editable()) store.set((state) => ({ ...state, passphrase }));
    },

    async submit() {
      const state = store.get();
      if (state.phase.name !== "editing") return;
      let content: SecretContent;
      if (state.mode === "text") {
        if (state.text.trim() === "") return store.set({ ...state, phase: { name: "editing", problem: "empty" } });
        if (textByteLength(state.text) > projectConfig.limits.textMaxBytes) {
          return store.set({ ...state, phase: { name: "editing", problem: "text-too-long" } });
        }
        content = { kind: "text", text: state.text };
      } else {
        if (state.file === null) return store.set({ ...state, phase: { name: "editing", problem: "empty" } });
        if (state.file.size > projectConfig.limits.fileMaxBytes) {
          return store.set({ ...state, phase: { name: "editing", problem: "file-too-large" } });
        }
        content = { kind: "file", file: state.file };
      }

      controller = new AbortController();
      store.set({ ...state, phase: { name: "working", progress: state.mode === "file" ? 0 : null } });
      try {
        const result = await createSecret(content, {
          ttlSeconds: state.ttlSeconds,
          passphrase: state.passphrase === "" ? null : state.passphrase,
          signal: controller.signal,
          onProgress: (fraction) => {
            const phase = store.get().phase;
            if (phase.name === "working" && phase.progress !== null) {
              store.set((current) => ({ ...current, phase: { name: "working", progress: fraction } }));
            }
          },
        });
        // Le contenu et la phrase de passe ne restent pas en mémoire une fois le lien créé.
        store.set((current) => ({ ...current, text: "", file: null, passphrase: "", phase: { name: "done", result } }));
      } catch (error) {
        const problem = isAbort(error) ? null : problemFor(error, state.mode);
        store.set((current) => ({ ...current, phase: { name: "editing", problem } }));
      } finally {
        controller = null;
      }
    },

    cancel() {
      controller?.abort(new DOMException("Envoi annulé", "AbortError"));
    },

    startOver() {
      store.set({ ...initialState(), mode: store.get().mode, ttlSeconds: store.get().ttlSeconds });
    },
  };
}
