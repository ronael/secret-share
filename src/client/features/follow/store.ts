import type { GoneReason } from "../../../shared/protocol";
import type { SecretInfo, SecretState } from "../../../shared/secret-state";
import { ApiError } from "../../core/http";
import { createStore, type Store } from "../../core/store";
import type { Followed } from "./usecases/follow-secret";

/** Ce que la page demande au serveur : où en est le secret, ou de l'effacer. */
export type FollowQuestion = keyof Followed;

/** `refused` : le serveur ne reconnaît pas ce lien de suivi, et n'a rien effacé. */
export type FollowProblem = "network" | "blocked" | "quota" | "refused";

/** Personne n'a encore ouvert le secret. */
export interface Waiting {
  name: "waiting";
  info: SecretInfo;
  /** Quand le serveur l'a dit : ce qui est affiché était vrai à ce moment-là. */
  checkedAt: number;
  /** La question en cours. */
  asking: FollowQuestion | null;
  /** Depuis quand la page demande de confirmer l'effacement ; null si on ne l'a pas demandé. */
  confirmingSince: number | null;
  /** La dernière question restée sans réponse, et pourquoi. */
  failure: { question: FollowQuestion; problem: FollowProblem } | null;
}

export type FollowPhase =
  /** Le serveur n'a pas encore répondu ; `slow` : depuis assez longtemps pour le dire. */
  | { name: "checking"; slow: boolean }
  /** Il n'a jamais répondu : on ne sait rien du secret. */
  | { name: "unreachable"; problem: FollowProblem; asking: boolean }
  | Waiting
  | { name: "gone"; reason: GoneReason | "unknown" }
  /** Le lien de suivi a été abîmé : la page le voit sans rien demander au serveur. */
  | { name: "damaged" };

export interface FollowState {
  phase: FollowPhase;
}

export interface FollowStore extends Store<FollowState> {
  /**
   * Demande où en est le secret : à l'arrivée, puis à chaque « Vérifier de nouveau ». Rend la
   * réponse affichée ; null si le serveur n'a pas répondu, ou si une autre question est en cours
   * ou posée depuis.
   */
  check(): Promise<SecretState | null>;
  /** On revient sur l'onglet : la question est reposée si la réponse date un peu. */
  comeBack(): Promise<void>;
  /** Premier clic sur « Effacer » : la page demande de confirmer. */
  askToWithdraw(): void;
  /** Finalement, on garde le secret. */
  keep(): void;
  /** Efface le secret, une fois confirmé. */
  withdraw(): Promise<void>;
}

/** Au-delà, la page dit qu'elle attend la réponse du serveur. */
export const CHECK_PATIENCE_MS = 700;
/** En deçà, revenir sur l'onglet ne redemande rien : la réponse est encore fraîche. */
export const FRESH_MS = 30_000;
/** Le bouton qui confirme prend la place du premier : un double-clic ne vaut pas une confirmation. */
export const CONFIRM_AFTER_MS = 500;

function problemFor(error: unknown): FollowProblem {
  if (!(error instanceof ApiError)) return "network";
  if (error.code === "bad-token") return "refused";
  return error.code === "quota" || error.code === "blocked" ? error.code : "network";
}

/** `followed` null : le lien est abîmé, il n'y a rien à demander. */
export function createFollowStore(followed: Followed | null): FollowStore {
  const store = createStore<FollowState>({ phase: followed === null ? { name: "damaged" } : { name: "checking", slow: false } });

  function answered(answer: SecretState): FollowPhase {
    if (answer.state === "gone") return { name: "gone", reason: answer.reason ?? "unknown" };
    const { phase } = store.get();
    // Une confirmation affichée ne disparaît pas sous les yeux de qui revient pour la donner.
    const confirmingSince = phase.name === "waiting" ? phase.confirmingSince : null;
    return { name: "waiting", info: answer.info, checkedAt: Date.now(), asking: null, confirmingSince, failure: null };
  }

  /** Ce qu'on savait du secret reste affiché, avec l'heure où c'était vrai. */
  function unanswered(question: FollowQuestion, error: unknown): FollowPhase {
    const problem = problemFor(error);
    const { phase } = store.get();
    return phase.name === "waiting" ? { ...phase, asking: null, failure: { question, problem } } : { name: "unreachable", problem, asking: false };
  }

  // Effacer n'attend pas la fin d'une vérification : seule la réponse à la dernière question compte.
  let lastTurn = 0;
  async function ask(question: FollowQuestion): Promise<SecretState | null> {
    if (followed === null) return null;
    lastTurn += 1;
    const turn = lastTurn;
    const next = await followed[question]().then(
      (answer) => ({ answer, phase: () => answered(answer) }),
      (error: unknown) => ({ answer: null, phase: () => unanswered(question, error) }),
    );
    if (turn !== lastTurn) return null;
    store.set({ phase: next.phase() });
    return next.answer;
  }

  /** Montre que la question est posée ; faux si une autre est déjà en cours, ou s'il n'y a rien à demander. */
  function startChecking(): boolean {
    const { phase } = store.get();
    if (phase.name === "waiting" && phase.asking === null) store.set({ phase: { ...phase, asking: "check", failure: null } });
    else if (phase.name === "unreachable" && !phase.asking) store.set({ phase: { ...phase, asking: true } });
    else return phase.name === "checking";
    return true;
  }

  async function check(): Promise<SecretState | null> {
    if (!startChecking()) return null;
    const patience = setTimeout(() => {
      if (store.get().phase.name === "checking") store.set({ phase: { name: "checking", slow: true } });
    }, CHECK_PATIENCE_MS);
    const answer = await ask("check");
    clearTimeout(patience);
    return answer;
  }

  return {
    ...store,
    check,

    async comeBack() {
      const { phase } = store.get();
      const stale = phase.name === "waiting" && Date.now() - phase.checkedAt >= FRESH_MS;
      if (stale || phase.name === "unreachable") await check();
    },

    askToWithdraw() {
      const { phase } = store.get();
      if (phase.name === "waiting" && phase.confirmingSince === null) store.set({ phase: { ...phase, confirmingSince: Date.now() } });
    },

    keep() {
      const { phase } = store.get();
      if (phase.name === "waiting" && phase.asking !== "withdraw") store.set({ phase: { ...phase, confirmingSince: null, failure: null } });
    },

    async withdraw() {
      const { phase } = store.get();
      if (phase.name !== "waiting" || phase.asking === "withdraw" || phase.confirmingSince === null) return;
      if (Date.now() - phase.confirmingSince < CONFIRM_AFTER_MS) return;
      store.set({ phase: { ...phase, asking: "withdraw", failure: null } });
      await ask("withdraw");
    },
  };
}
