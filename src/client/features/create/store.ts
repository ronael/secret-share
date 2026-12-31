import { CryptoError, normalizePassphrase, textByteLength } from "../../../crypto";
import { projectConfig } from "../../../project/config/index";
import { type CreationProblem, creationProblem } from "../../core/creation-problem";
import { ApiError, isAbort } from "../../core/http";
import { suggestPassphrase } from "../../core/passphrase";
import { createStore, type Store } from "../../core/store";
import { firstSum } from "./checksum";
import { leavingFiles, type Photos, type PhotoWishes, shownNames, uncleanedPhoto, whatPhotosTell } from "./photo/leaving";
import { type PhotoReading, readPhoto } from "./photo/read-photo";
import { FileChangedError } from "./read-file";
import { tooHeavy } from "./usage";
import type { CreatedSecret, CreateOptions, SecretContent } from "./usecases/create-secret";
import { PhotoError, type PhotoProblem, prepareFiles, type StampPhoto } from "./usecases/prepare-files";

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
  | PhotoProblem
  | "passphrase-empty"
  | CreationProblem;

export type CreatePhase =
  /** `fileName` : le fichier en cause, quand il n'y en a qu'un. */
  | { name: "editing"; problem: CreateProblem | null; fileName?: string }
  /** `progress` null : durée inconnue, celle d'un texte, ou d'un filigrane qui se dessine. */
  /** `waiting` : la connexion a lâché, et l'envoi attend son retour. */
  | { name: "working"; progress: number | null; waiting: boolean }
  | { name: "done"; result: CreatedSecret };

export interface CreateState {
  mode: CreateMode;
  text: string;
  /** Dans l'ordre où on les a choisis. Un seul part tel quel, plusieurs dans une archive. */
  files: readonly File[];
  /** Ce que la page a lu des fichiers choisis ; un fichier n'y est pas tant qu'elle ne l'a pas lu. */
  photos: Photos;
  /** Les photos partent sans ce qu'elles disent sans le montrer : le lieu, la date, l'appareil. */
  photosCleaned: boolean;
  /** Un texte est posé en travers de chaque photo. */
  watermarkOn: boolean;
  watermark: string;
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
  setPhotosCleaned(on: boolean): void;
  setWatermarkOn(on: boolean): void;
  setWatermark(text: string): void;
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
    photos: new Map(),
    photosCleaned: true,
    watermarkOn: false,
    watermark: "",
    ttlSeconds: projectConfig.ttl.defaultSeconds,
    passphraseOn: false,
    passphrase: "",
    passphraseSuggested: false,
    phase: { name: "editing", problem: null },
  };
}

function problemFor(error: unknown, mode: CreateMode): CreateProblem {
  if (error instanceof FileChangedError) return "file-changed";
  if (error instanceof PhotoError) return error.problem;
  const tooLarge = (error instanceof CryptoError || error instanceof ApiError) && error.code === "too-large";
  if (tooLarge) return mode === "text" ? "text-too-long" : "file-too-large";
  return creationProblem(error);
}

/** Le problème signalé disparaît dès qu'on corrige ce qui le causait. `only` : ceux-là, et pas un autre. */
function clearProblem({ phase }: CreateState, ...only: readonly CreateProblem[]): CreatePhase {
  if (phase.name !== "editing" || phase.problem === null) return phase;
  return only.length === 0 || only.includes(phase.problem) ? { name: "editing", problem: null } : phase;
}

const wishesOf = ({ photosCleaned, watermarkOn, watermark }: CreateState): PhotoWishes => ({
  cleaned: photosCleaned,
  watermark: watermarkOn ? watermark.trim() : null,
});

/** Les fichiers choisis, tels qu'ils partiront. */
const leaving = (state: CreateState): File[] => leavingFiles(state.files, state.photos, wishesOf(state));

/**
 * Un message nomme un fichier comme la liste le montre : sinon, comment savoir duquel il parle ? `ready` : les mêmes,
 * une fois prêts à partir. C'est parfois l'un d'eux qui ne se lit plus.
 */
function shownName(state: CreateState, file: File, ready: readonly File[] = []): string {
  const at = Math.max(state.files.indexOf(file), ready.indexOf(file));
  return shownNames(leaving(state))[at] ?? file.name;
}

/** Ceux-là ne tiennent pas à une photo plus qu'à une autre. */
const ABOUT_ALL: ReadonlySet<PhotoProblem> = new Set<PhotoProblem>(["watermark-empty", "stamped-too-large"]);

/** Le fichier en cause, quand il n'y en a qu'un. */
function culpritOf(error: unknown, state: CreateState, ready: readonly File[]): { fileName?: string } {
  const named = error instanceof FileChangedError || (error instanceof PhotoError && !ABOUT_ALL.has(error.problem));
  return named ? { fileName: shownName(state, error.file, ready) } : {};
}

/** Ce qui se voit dès qu'on choisit les fichiers, sans attendre l'envoi. */
const FILES_PROBLEMS: ReadonlySet<CreateProblem | null> = new Set<CreateProblem>(["file-too-large", "files-too-large", "photo-not-cleaned"]);

/** Le même état, avec ce qui empêcherait ses fichiers de partir. */
function checked(state: CreateState): CreateState {
  const heavy = tooHeavy(leaving(state));
  const unclean = heavy === null ? uncleanedPhoto(state.files, state.photos, wishesOf(state)) : undefined;
  return {
    ...state,
    phase: unclean === undefined ? { name: "editing", problem: heavy } : { name: "editing", problem: "photo-not-cleaned", fileName: shownName(state, unclean) },
  };
}

export function createCreateStore(createSecret: CreateSecretFn, stampPhoto: StampPhoto): CreateStore {
  const store = createStore<CreateState>(initialState());
  let controller: AbortController | null = null;

  const editable = () => store.get().phase.name === "editing";

  /** Même sans rien de trop, les fichiers déjà lus dépassent ce qui peut partir : il faudra en retirer, quoi que disent les autres. */
  function overflow(found: Photos): boolean {
    const { files, photos } = store.get();
    let bytes = 0;
    for (const file of files) if (found.has(file) || photos.has(file)) bytes += ((found.get(file) ?? photos.get(file))?.cleaned ?? file).size;
    return bytes > projectConfig.limits.fileMaxBytes;
  }

  /** Lit ces fichiers : la page dit ce que contiennent les photos dès qu'elle le sait. */
  async function readPhotos(files: readonly File[]): Promise<void> {
    const found = new Map<File, PhotoReading | null>();
    for (const file of files) {
      if (overflow(found)) break;
      if (file.size > projectConfig.limits.fileMaxBytes) continue;
      // Illisible, il a changé depuis qu'on l'a choisi : cela se dit au moment d'envoyer.
      const reading = await readPhoto(file).catch(() => undefined);
      if (reading !== undefined) found.set(file, reading);
    }
    store.set((state) => {
      const here = [...found].filter(([file]) => state.files.includes(file) && !state.photos.has(file));
      if (here.length === 0) return state;
      const next = { ...state, photos: new Map([...state.photos, ...here]) };
      if (state.mode !== "file" || state.phase.name !== "editing") return next;
      // Un autre message, un dossier refusé par exemple, reste affiché.
      const { phase } = checked(next);
      const speaks = phase.name === "editing" && phase.problem !== null;
      return speaks || FILES_PROBLEMS.has(state.phase.problem) ? { ...next, phase } : next;
    });
    // Les autres fichiers se lisent en entier maintenant, eux aussi : c'est ainsi qu'on saura, au moment de partir, s'ils ont changé.
    for (const file of found.keys()) await firstSum(file).catch(() => undefined);
  }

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
      const files = [...store.get().files, ...added];
      if (files.length > projectConfig.limits.archiveMaxFiles) return store.set((state) => ({ ...state, phase: { name: "editing", problem: "too-many-files" } }));
      // Trop lourds, on le dit dès qu'on les choisit, pas au moment d'envoyer.
      store.set((state) => checked({ ...state, files }));
      void readPhotos(added);
    },
    removeFile(file) {
      if (!editable()) return;
      const files = store.get().files.filter((other) => other !== file);
      store.set((state) => {
        const photos = new Map([...state.photos].filter(([photo]) => photo !== file));
        // Laisser partir une photo telle quelle vaut pour celle-là, pas pour la prochaine. Sans photo qui dise quelque chose, l'option ne se voit plus.
        return checked({ ...state, files, photos, photosCleaned: state.photosCleaned || whatPhotosTell(files, photos).telling === 0 });
      });
      // Un lot trop lourd ne se lit pas en entier : la place revenue, on lit ceux qui attendaient.
      void readPhotos(files.filter((other) => !store.get().photos.has(other)));
    },
    refuseFolder() {
      if (editable()) store.set((state) => ({ ...state, phase: { name: "editing", problem: "folder" } }));
    },
    sendTextAsFile(name) {
      if (!editable()) return;
      // Le texte reste dans son champ jusqu'à l'envoi : retirer le fichier ne le perd pas. Lui seul
      // part : des fichiers choisis plus tôt, qu'on ne voyait plus, ne doivent pas suivre.
      const file = new File([store.get().text], name, { type: "text/plain" });
      store.set((state) => ({ ...state, mode: "file", files: [file], photos: new Map(), photosCleaned: true, phase: { name: "editing", problem: null } }));
    },
    setPhotosCleaned(photosCleaned) {
      if (editable()) store.set((state) => checked({ ...state, photosCleaned }));
    },
    setWatermarkOn(watermarkOn) {
      // Sans filigrane, son texte n'est pas gardé.
      if (editable()) store.set((state) => checked({ ...state, watermarkOn, watermark: watermarkOn ? state.watermark : "" }));
    },
    setWatermark(watermark) {
      if (editable()) store.set((state) => ({ ...state, watermark, phase: clearProblem(state, "watermark-empty", "photo-not-stamped") }));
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
        phase: clearProblem(state, "passphrase-empty"),
      }));
    },
    setPassphrase(passphrase) {
      if (!editable()) return;
      store.set((state) => ({
        ...state,
        passphrase,
        // Retouchée, elle est à la personne : elle la connaît.
        passphraseSuggested: false,
        phase: clearProblem(state, "passphrase-empty"),
      }));
    },
    suggestPassphrase() {
      if (!editable()) return;
      store.set((state) => ({
        ...state,
        passphraseOn: true,
        passphrase: suggestPassphrase(),
        passphraseSuggested: true,
        phase: clearProblem(state, "passphrase-empty"),
      }));
    },

    async submit() {
      const state = store.get();
      if (state.phase.name !== "editing") return;
      const stamping = state.mode === "file" && state.watermarkOn && whatPhotosTell(state.files, state.photos).photos > 0;
      if (state.mode === "text") {
        if (state.text.trim() === "") return store.set({ ...state, phase: { name: "editing", problem: "empty" } });
        if (textByteLength(state.text) > projectConfig.limits.textMaxBytes) {
          return store.set({ ...state, phase: { name: "editing", problem: "text-too-long" } });
        }
      } else {
        if (state.files.length === 0) return store.set({ ...state, phase: { name: "editing", problem: "empty" } });
        const next = checked(state);
        if (next.phase.name === "editing" && next.phase.problem !== null) return store.set(next);
        if (stamping && state.watermark.trim() === "") return store.set({ ...state, phase: { name: "editing", problem: "watermark-empty" } });
      }
      if (state.passphraseOn && normalizePassphrase(state.passphrase) === "") {
        return store.set({ ...state, phase: { name: "editing", problem: "passphrase-empty" } });
      }

      controller = new AbortController();
      const { signal } = controller;
      let ready: readonly File[] = [];
      store.set({ ...state, phase: { name: "working", progress: state.mode === "file" && !stamping ? 0 : null, waiting: false } });
      try {
        let content: SecretContent = { kind: "text", text: state.text };
        if (state.mode === "file") {
          ready = await prepareFiles(state.files, wishesOf(state), stampPhoto, signal);
          content = { kind: "files", files: ready };
          store.set((current) => ({ ...current, phase: { name: "working", progress: 0, waiting: false } }));
        }
        const result = await createSecret(content, {
          ttlSeconds: state.ttlSeconds,
          passphrase: state.passphraseOn ? state.passphrase : null,
          signal,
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
        store.set((current) => ({
          ...current,
          text: "",
          files: [],
          photos: new Map(),
          watermark: "",
          passphrase: "",
          passphraseSuggested: false,
          phase: { name: "done", result },
        }));
      } catch (error) {
        const problem = isAbort(error) ? null : problemFor(error, state.mode);
        store.set((current) => ({ ...current, phase: { name: "editing", problem, ...culpritOf(error, current, ready) } }));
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
