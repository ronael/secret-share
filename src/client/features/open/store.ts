import { CryptoError, type FileHeader, normalizePassphrase } from "../../../crypto";
import { ApiError } from "../../core/http";
import { type ServiceProblem, serviceProblem } from "../../core/service-problem";
import { createStore, type Store } from "../../core/store";
import { NoRoomError } from "../../../shared/blob-room";
import { diskName } from "../../../shared/disk-name";
import type { GoneReason } from "../../../shared/protocol";
import type { SecretInfo, SecretState } from "../../../shared/secret-state";
import type { ReceivedFile, UnsealedSecret, UnsealFn } from "./usecases/open-secret";

/** Ce qui tient à la phrase de passe s'affiche sous son champ ; ce qui tient au service ou à l'appareil, près du bouton. */
export type PassphraseProblem = "passphrase-required" | "bad-passphrase";
/** `no-room` : l'appareil ne pourrait pas garder le fichier ; on n'a donc rien ouvert. */
export type SealedProblem = PassphraseProblem | ServiceProblem | "no-room";

export function aboutPassphrase(problem: SealedProblem): problem is PassphraseProblem {
  return problem === "passphrase-required" || problem === "bad-passphrase";
}

export type OpenPhase =
  /** On demande au serveur si le secret attend encore ; rien n'est affiché si la réponse est rapide. */
  | { name: "checking" }
  | { name: "sealed"; problem: SealedProblem | null; attemptsLeft: number | null }
  | { name: "opening" }
  /** `erased` : le serveur a confirmé avoir effacé sa copie. */
  | { name: "text"; text: string; erased: boolean }
  | { name: "file-downloading"; size: number; received: number; header: FileHeader | null }
  /** `size` : la taille chiffrée, dont dépend le délai pour réessayer. `why` : il n'est pas arrivé en entier, ou l'appareil n'a pas pu le garder. */
  | { name: "file-failed"; size: number; header: FileHeader | null; why: "interrupted" | "no-room" }
  /** `saved` : on a demandé à l'enregistrer, et le serveur en est prévenu. */
  | { name: "file-ready"; file: ReceivedFile; saved: boolean; erased: boolean }
  /**
   * « opened » : quelqu'un l'a ouvert, peut-être pas vous. « unreceived » : ouvert ici,
   * mais le délai pour tout recevoir est passé. « unknown » : aucun secret à cette
   * adresse, ou le serveur n'a pas dit pourquoi.
   */
  | { name: "gone"; reason: GoneReason | "unknown" }
  | { name: "corrupt" }
  | { name: "invalid-link"; reason: InvalidLinkReason };

/**
 * Pourquoi un lien ne peut pas s'ouvrir. `damaged` : il a été abîmé en route, et la page
 * l'a vu sans rien demander au serveur. `newer` : il vient d'une version plus récente du
 * service, que cette page ne sait pas lire. `exposed` : une application a mis sa clé dans
 * l'adresse, qui est partie au serveur. `refused` : le serveur ne le reconnaît pas, alors
 * qu'aucune phrase de passe n'était attendue ; le même lien échouerait à chaque essai.
 */
export type InvalidLinkReason = "damaged" | "newer" | "exposed" | "refused";

/** Pourquoi le texte ouvert est caché : on l'a demandé, on a quitté la page, ou on vient de le copier. */
export type Mask = "asked" | "away" | "copied";

export interface OpenState {
  hasPassphrase: boolean;
  passphrase: string;
  phase: OpenPhase;
  /** Le texte ouvert est caché, et n'est alors plus dans la page ; null quand il se lit. */
  mask: Mask | null;
  /** Connu après la vérification ; null tant qu'elle n'a pas répondu (ou si elle a échoué). */
  info: SecretInfo | null;
  /** Un essai fait ici s'est perdu en route, et a pu ouvrir le secret : il n'attendrait alors plus que cette page, et pas longtemps. */
  lostTry: boolean;
}

export interface OpenStore extends Store<OpenState> {
  /** Vérifie que le secret attend encore, sans le consommer. */
  check(): Promise<void>;
  setPassphrase(passphrase: string): void;
  open(): Promise<void>;
  retryDownload(): Promise<void>;
  /** Le fichier est enregistré : le serveur peut effacer sa copie. Une seule fois. */
  fileSaved(): Promise<void>;
  /** Cache le texte ouvert ; sans effet s'il n'y en a pas, ou s'il l'est déjà. */
  hideText(why: Mask): void;
  showText(): void;
}

export type PeekFn = () => Promise<SecretState>;

/** Ce qu'on sait dès l'arrivée quand l'adresse ne permet de rien ouvrir. */
export type DeadLink = Extract<OpenPhase, { name: "gone" | "invalid-link" }>;

/** Au-delà, le pli s'affiche sans attendre la vérification, qui le complétera ; on l'attend encore autant avant d'ouvrir. */
export const CHECK_PATIENCE_MS = 700;

const SEALED: OpenPhase = { name: "sealed", problem: null, attemptsLeft: null };

/** Le nom reçu prend ici, et ici seulement, sa forme définitive : la page juge, montre et enregistre le même. */
const named = (header: FileHeader): FileHeader => ({ ...header, name: diskName(header.name) });

export interface OpenStoreOptions {
  /** Vérification sans consommer ; sans elle, le pli s'affiche aussitôt. */
  peek?: PeekFn | null;
  patienceMs?: number;
  /** Cette page a déjà demandé à l'ouvrir avant d'être rechargée : « déjà ouvert » parle peut-être d'elle. */
  resumed?: boolean;
  /** L'appareil pourrait-il garder un fichier de cette taille ? Sans cette question, on ouvre sans le savoir. */
  hasRoom?: ((bytes: number) => Promise<boolean>) | null;
}

/** `unseal` : comment ouvrir le secret, ou pourquoi il n'y a rien à ouvrir. */
export function createOpenStore(unseal: UnsealFn | DeadLink, hasPassphrase: boolean, options: OpenStoreOptions = {}): OpenStore {
  const { peek = null, patienceMs = CHECK_PATIENCE_MS, resumed = false, hasRoom = null } = options;
  // Un lien mort le dit tout de suite ; sinon, l'enveloppe attend la réponse du serveur, s'il faut la lui demander.
  const ready: OpenPhase = peek === null ? SEALED : { name: "checking" };
  const store = createStore<OpenState>({
    hasPassphrase,
    passphrase: "",
    phase: typeof unseal === "function" ? ready : unseal,
    mask: null,
    info: null,
    // Rechargée après un essai, la page ne sait plus ce qu'il a donné.
    lostTry: resumed,
  });
  let pendingFile: Extract<UnsealedSecret, { kind: "file" }> | null = null;
  /** On a déjà demandé à l'ouvrir ici, même si la réponse s'est perdue. */
  let attempted = resumed;
  /** La vérification en cours, s'il y en a une. */
  let checking: Promise<void> = Promise.resolve();

  async function download(file: Extract<UnsealedSecret, { kind: "file" }>): Promise<void> {
    pendingFile = file;
    store.set((state) => ({ ...state, phase: { name: "file-downloading", size: file.size, received: 0, header: null } }));
    let lastShown = 0;
    try {
      const decrypted = await file.download((received, header) => {
        // Une mise à jour par point de pourcentage suffit à l'affichage.
        if (received - lastShown < file.size / 100 && received < file.size) return;
        lastShown = received;
        store.set((state) => ({ ...state, phase: { name: "file-downloading", size: file.size, received, header: header === null ? null : named(header) } }));
      });
      // Le serveur garde sa copie jusqu'à l'enregistrement : `pendingFile` le lui dira.
      store.set((state) => ({ ...state, phase: { name: "file-ready", file: { ...decrypted, header: named(decrypted.header) }, saved: false, erased: false } }));
    } catch (error) {
      if (error instanceof CryptoError) {
        pendingFile = null;
        store.set((state) => ({ ...state, phase: { name: "corrupt" } }));
      } else if (error instanceof ApiError && error.code === "gone") {
        pendingFile = null;
        store.set((state) => ({ ...state, phase: { name: "gone", reason: error.reason ?? "unknown" } }));
      } else {
        const phase = store.get().phase;
        const header = phase.name === "file-downloading" ? phase.header : null;
        const why = error instanceof NoRoomError ? "no-room" : "interrupted";
        store.set((state) => ({ ...state, phase: { name: "file-failed", size: file.size, header, why } }));
      }
    }
  }

  async function check(ask: PeekFn): Promise<void> {
    const patience = setTimeout(() => {
      if (store.get().phase.name === "checking") store.set((state) => ({ ...state, phase: SEALED }));
    }, patienceMs);
    try {
      const result = await ask();
      if (result.state === "sealed") {
        store.set((state) => ({ ...state, info: result.info, phase: state.phase.name === "checking" ? SEALED : state.phase }));
      } else if (!attempted || result.reason !== "opened") {
        // Ouvert ou expiré : inutile d'attendre un clic pour le dire.
        store.set((state) => ({ ...state, phase: { name: "gone", reason: result.reason ?? "unknown" } }));
      } else if (store.get().phase.name === "checking") {
        // Une ouverture déjà tentée ici le découvrira d'elle-même : « ouvert » parle peut-être d'elle.
        store.set((state) => ({ ...state, phase: SEALED }));
      }
    } catch {
      // La vérification n'est qu'un confort : en cas de souci, on laisse ouvrir.
      if (store.get().phase.name === "checking") store.set((state) => ({ ...state, phase: SEALED }));
    } finally {
      clearTimeout(patience);
    }
  }

  /** L'appareil pourrait-il garder ce qu'on s'apprête à ouvrir ? Cliquer très vite fait attendre un instant de savoir ce que c'est. */
  async function roomForIt(roomFor: (bytes: number) => Promise<boolean>): Promise<boolean> {
    if (store.get().info === null) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const patience = new Promise((resolve) => {
        timer = setTimeout(resolve, patienceMs);
      });
      await Promise.race([checking, patience]);
      clearTimeout(timer);
    }
    const { info } = store.get();
    return info?.kind !== "file" || roomFor(info.approxBytes);
  }

  return {
    ...store,
    check() {
      if (peek !== null && store.get().phase.name === "checking") checking = check(peek);
      return checking;
    },

    setPassphrase(passphrase) {
      const { phase } = store.get();
      if (phase.name !== "sealed") return;
      const problem = phase.problem === "passphrase-required" ? null : phase.problem;
      store.set((state) => ({ ...state, passphrase, phase: { ...phase, problem } }));
    },

    async open() {
      const state = store.get();
      if (state.phase.name !== "sealed" || typeof unseal !== "function") return;
      if (state.hasPassphrase && normalizePassphrase(state.passphrase) === "") {
        store.set({ ...state, phase: { ...state.phase, problem: "passphrase-required" } });
        return;
      }
      store.set({ ...state, phase: { name: "opening" } });
      // Déjà ouvert ici, le secret n'attend plus que cette page : la refuser le perdrait.
      if (hasRoom !== null && !attempted) {
        const enough = await roomForIt(hasRoom);
        // Entre-temps, la vérification a pu répondre qu'il n'y a plus rien à ouvrir.
        if (store.get().phase.name !== "opening") return;
        if (!enough) {
          store.set((current) => ({ ...current, phase: { name: "sealed", problem: "no-room", attemptsLeft: null } }));
          return;
        }
      }
      attempted = true;
      let unsealed: UnsealedSecret;
      try {
        unsealed = await unseal(state.hasPassphrase ? state.passphrase : null);
      } catch (error) {
        let phase: OpenPhase;
        let { lostTry } = state;
        if (error instanceof ApiError && error.code === "gone") {
          phase = { name: "gone", reason: error.reason ?? "unknown" };
        } else if (error instanceof ApiError && error.code === "bad-token") {
          // Sans phrase de passe, le jeton ne dépend que du lien : réessayer ne ferait
          // qu'user les essais qui restent, jusqu'à effacer le secret.
          if (error.attemptsLeft === 0) phase = { name: "gone", reason: "attempts" };
          else if (!state.hasPassphrase) phase = { name: "invalid-link", reason: "refused" };
          else phase = { name: "sealed", problem: "bad-passphrase", attemptsLeft: error.attemptsLeft };
        } else if (error instanceof CryptoError) {
          phase = { name: "corrupt" };
        } else {
          const problem = serviceProblem(error);
          // Les autres refus viennent avant que le serveur ne voie la demande : ils n'ont rien ouvert.
          lostTry ||= problem === "network" || problem === "server";
          phase = { name: "sealed", problem, attemptsLeft: null };
        }
        store.set((current) => ({ ...current, phase, lostTry }));
        return;
      }
      // La phrase de passe ne sert plus : on l'oublie.
      store.set((current) => ({ ...current, passphrase: "" }));
      if (unsealed.kind === "text") {
        store.set((current) => ({ ...current, phase: { name: "text", text: unsealed.text, erased: unsealed.erased } }));
      } else {
        await download(unsealed);
      }
    },

    async retryDownload() {
      if (store.get().phase.name === "file-failed" && pendingFile !== null) await download(pendingFile);
    },

    async fileSaved() {
      const { phase } = store.get();
      if (phase.name !== "file-ready" || phase.saved || pendingFile === null) return;
      store.set((state) => ({ ...state, phase: { ...phase, saved: true } }));
      const erased = await pendingFile.received();
      store.set((state) => (state.phase.name === "file-ready" ? { ...state, phase: { ...state.phase, erased } } : state));
    },

    hideText(why) {
      const { phase, mask } = store.get();
      if (phase.name === "text" && mask === null) store.set((state) => ({ ...state, mask: why }));
    },
    showText() {
      store.set((state) => (state.mask === null ? state : { ...state, mask: null }));
    },
  };
}
