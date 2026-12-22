import { CryptoError, normalizePassphrase, textByteLength } from "../../../crypto";
import { projectConfig } from "../../../project/config/index";
import { ApiError, isAbort } from "../../core/http";
import { createStore, type Store } from "../../core/store";
import { suggestPassphrase } from "./passphrase";
import type { CreatedSecret, CreateOptions, SecretContent } from "./usecases/create-secret";

export type CreateMode = "text" | "file";

export type CreateProblem =
  | "empty"
  | "text-too-long"
  | "file-too-large"
  | "passphrase-empty"
  | "session-expired"
  | "blocked"
  | "rate-limited"
  | "quota"
  | "daily-limit"
  | "network"
  | "server";

export type CreatePhase =
  | { name: "editing"; problem: CreateProblem | null }
  /** `progress` null : durée inconnue (texte, ou fichier en un seul morceau). */
  /** `waiting` : la connexion a lâché, et l'envoi attend son retour. */
  | { name: "working"; progress: number | null; waiting: boolean }
  | { name: "done"; result: CreatedSecret };

export interface CreateState {
  mode: CreateMode;
  text: string;
  file: File | null;
  ttlSeconds: number;
  /** Une phrase de passe est demandée en plus du lien. */
  passphraseOn: boolean;
  passphrase: string;
  /** La phrase de passe vient du service, et personne ne l'a retouchée : il faut la noter. */
  passphraseSuggested: boolean;
  phase: CreatePhase;
}

export interface CreateStore extends Store<CreateState> {
  setMode(mode: CreateMode): void;
  setText(text: string): void;
  setFile(file: File | null): void;
  /** Un texte trop long pour partir tel quel devient un fichier, sans que la personne ait à en refaire un. */
  sendTextAsFile(name: string): void;
  setTtl(seconds: number): void;
  setPassphraseOn(on: boolean): void;
  setPassphrase(passphrase: string): void;
  /** Remplace la phrase de passe par une phrase tirée au hasard. */
  suggestPassphrase(): void;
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
    passphraseOn: false,
    passphrase: "",
    passphraseSuggested: false,
    phase: { name: "editing", problem: null },
  };
}

function problemFor(error: unknown, mode: CreateMode): CreateProblem {
  if (error instanceof CryptoError && error.code === "too-large") {
    return mode === "text" ? "text-too-long" : "file-too-large";
  }
  if (error instanceof ApiError) {
    if (error.code === "session-expired" || error.code === "unauthorized") return "session-expired";
    if (error.code === "blocked") return "blocked";
    if (error.code === "too-large") return mode === "text" ? "text-too-long" : "file-too-large";
    if (error.code === "rate-limited") return "rate-limited";
    if (error.code === "quota") return "quota";
    if (error.code === "daily-limit") return "daily-limit";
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
      if (!editable()) return;
      // Un fichier trop lourd est signalé dès qu'il est choisi, pas au moment d'envoyer.
      const tooLarge = file !== null && file.size > projectConfig.limits.fileMaxBytes;
      store.set((state) => ({
        ...state,
        file,
        phase: tooLarge ? { name: "editing", problem: "file-too-large" } : clearProblem(state),
      }));
    },
    sendTextAsFile(name) {
      if (!editable()) return;
      // Le texte reste dans son champ jusqu'à l'envoi : retirer le fichier ne le perd pas.
      const file = new File([store.get().text], name, { type: "text/plain" });
      store.set((state) => ({ ...state, mode: "file", file, phase: { name: "editing", problem: null } }));
    },
    setTtl(ttlSeconds) {
      if (editable() && (projectConfig.ttl.optionsSeconds as readonly number[]).includes(ttlSeconds)) {
        store.set((state) => ({ ...state, ttlSeconds }));
      }
    },
    setPassphraseOn(passphraseOn) {
      if (!editable()) return;
      // Sans phrase de passe, rien de ce qui avait été saisi n'est gardé.
      store.set((state) => ({
        ...state,
        passphraseOn,
        passphrase: passphraseOn ? state.passphrase : "",
        passphraseSuggested: passphraseOn && state.passphraseSuggested,
        phase: state.phase.name === "editing" && state.phase.problem === "passphrase-empty" ? { name: "editing", problem: null } : state.phase,
      }));
    },
    setPassphrase(passphrase) {
      if (!editable()) return;
      store.set((state) => ({
        ...state,
        passphrase,
        // Retouchée, elle est à la personne : elle la connaît.
        passphraseSuggested: false,
        phase: state.phase.name === "editing" && state.phase.problem === "passphrase-empty" ? { name: "editing", problem: null } : state.phase,
      }));
    },
    suggestPassphrase() {
      if (!editable()) return;
      store.set((state) => ({
        ...state,
        passphraseOn: true,
        passphrase: suggestPassphrase(),
        passphraseSuggested: true,
        phase: state.phase.name === "editing" && state.phase.problem === "passphrase-empty" ? { name: "editing", problem: null } : state.phase,
      }));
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
      if (state.passphraseOn && normalizePassphrase(state.passphrase) === "") {
        return store.set({ ...state, phase: { name: "editing", problem: "passphrase-empty" } });
      }

      controller = new AbortController();
      store.set({ ...state, phase: { name: "working", progress: state.mode === "file" ? 0 : null, waiting: false } });
      try {
        const result = await createSecret(content, {
          ttlSeconds: state.ttlSeconds,
          passphrase: state.passphraseOn ? state.passphrase : null,
          signal: controller.signal,
          onProgress: (fraction) => {
            const phase = store.get().phase;
            if (phase.name === "working" && phase.progress !== null) {
              store.set((current) => ({ ...current, phase: { ...phase, progress: fraction } }));
            }
          },
          onWaiting: (waiting) => {
            const phase = store.get().phase;
            if (phase.name === "working") store.set((current) => ({ ...current, phase: { ...phase, waiting } }));
          },
        });
        // Le contenu et la phrase de passe ne restent pas en mémoire une fois le lien créé.
        store.set((current) => ({ ...current, text: "", file: null, passphrase: "", passphraseSuggested: false, phase: { name: "done", result } }));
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

/** Taille du texte une fois encodé, comparée à la limite. */
export function textUsage(text: string): { bytes: number; limit: number } {
  return { bytes: textByteLength(text), limit: projectConfig.limits.textMaxBytes };
}
