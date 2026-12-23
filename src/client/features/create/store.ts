import { CryptoError, normalizePassphrase, textByteLength } from "../../../crypto";
import { projectConfig } from "../../../project/config/index";
import { ApiError, isAbort } from "../../core/http";
import { createStore, type Store } from "../../core/store";
import { suggestPassphrase } from "./passphrase";
import { FileChangedError } from "./read-file";
import type { CreatedSecret, CreateOptions, SecretContent } from "./usecases/create-secret";
import { zipSize } from "./zip";

export type CreateMode = "text" | "file";

export type CreateProblem =
  | "empty"
  | "text-too-long"
  | "file-too-large"
  /** Aucun ne dépasse forcément la limite, mais tous ensemble, si. */
  | "files-too-large"
  | "too-many-files"
  | "folder"
  /** Modifié, déplacé ou effacé depuis qu'on l'a choisi. */
  | "file-changed"
  | "passphrase-empty"
  | "session-expired"
  | "blocked"
  | "rate-limited"
  | "quota"
  | "daily-limit"
  | "network"
  | "server";

export type CreatePhase =
  /** `fileName` : le fichier en cause, avec « file-changed ». */
  | { name: "editing"; problem: CreateProblem | null; fileName?: string }
  /** `progress` null : durée inconnue (texte, ou fichier en un seul morceau). */
  /** `waiting` : la connexion a lâché, et l'envoi attend son retour. */
  | { name: "working"; progress: number | null; waiting: boolean }
  | { name: "done"; result: CreatedSecret };

export interface CreateState {
  mode: CreateMode;
  text: string;
  /** Dans l'ordre où on les a choisis. Un seul part tel quel, plusieurs dans une archive. */
  files: readonly File[];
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
  /** Choisis, déposés ou collés, des fichiers s'ajoutent toujours à ceux qui sont là. */
  addFiles(files: readonly File[]): void;
  removeFile(file: File): void;
  /** Un dossier déposé ne part pas : on le dit, plutôt que de l'oublier en silence. */
  refuseFolder(): void;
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

export type CreateSecretFn = (content: SecretContent, options: Omit<CreateOptions, "origin" | "archiveName">) => Promise<CreatedSecret>;

function initialState(): CreateState {
  return {
    mode: "text",
    text: "",
    files: [],
    ttlSeconds: projectConfig.ttl.defaultSeconds,
    passphraseOn: false,
    passphrase: "",
    passphraseSuggested: false,
    phase: { name: "editing", problem: null },
  };
}

function problemFor(error: unknown, mode: CreateMode): CreateProblem {
  if (error instanceof FileChangedError) return "file-changed";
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

/** Des fichiers trop lourds sont signalés dès qu'on les choisit, pas au moment d'envoyer. */
function tooHeavy(files: readonly File[]): CreateProblem | null {
  const { bytes, limit } = filesUsage(files);
  if (bytes <= limit) return null;
  return files.length > 1 ? "files-too-large" : "file-too-large";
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
    addFiles(added) {
      if (!editable()) return;
      store.set((state) => {
        const files = [...state.files, ...added];
        if (files.length > projectConfig.limits.archiveMaxFiles) return { ...state, phase: { name: "editing", problem: "too-many-files" } };
        return { ...state, files, phase: { name: "editing", problem: tooHeavy(files) } };
      });
    },
    removeFile(file) {
      if (!editable()) return;
      store.set((state) => {
        const files = state.files.filter((other) => other !== file);
        return { ...state, files, phase: { name: "editing", problem: tooHeavy(files) } };
      });
    },
    refuseFolder() {
      if (editable()) store.set((state) => ({ ...state, phase: { name: "editing", problem: "folder" } }));
    },
    sendTextAsFile(name) {
      if (!editable()) return;
      // Le texte reste dans son champ jusqu'à l'envoi : retirer le fichier ne le perd pas. Lui seul
      // part : des fichiers choisis plus tôt, qu'on ne voyait plus, ne doivent pas suivre.
      const file = new File([store.get().text], name, { type: "text/plain" });
      store.set((state) => ({ ...state, mode: "file", files: [file], phase: { name: "editing", problem: null } }));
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
        const problem = state.files.length === 0 ? "empty" : tooHeavy(state.files);
        if (problem !== null) return store.set({ ...state, phase: { name: "editing", problem } });
        content = { kind: "files", files: state.files };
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
        store.set((current) => ({ ...current, text: "", files: [], passphrase: "", passphraseSuggested: false, phase: { name: "done", result } }));
      } catch (error) {
        const problem = isAbort(error) ? null : problemFor(error, state.mode);
        const culprit = error instanceof FileChangedError ? { fileName: error.fileName } : {};
        store.set((current) => ({ ...current, phase: { name: "editing", problem, ...culprit } }));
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

/** Taille de ce qui partira, comparée à la limite : le fichier, ou l'archive qui les réunit. */
export function filesUsage(files: readonly File[]): { bytes: number; limit: number } {
  const [file] = files;
  return { bytes: files.length > 1 ? zipSize(files) : (file?.size ?? 0), limit: projectConfig.limits.fileMaxBytes };
}
