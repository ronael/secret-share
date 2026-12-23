import type { GoneReason } from "../../../shared/protocol";
import type { SecretInfo, SecretState } from "../../../shared/secret-state";
import { createStore, type Store } from "../../core/store";
import { CHECKING, type Waiting as WaitingFor, watch, type WatchPhase, type WatchReply } from "../../core/watch";
import type { Followed } from "./usecases/follow-secret";

/** Personne n'a encore ouvert le secret. */
export type Waiting = WaitingFor<SecretInfo>;

/** Il n'y a plus rien à suivre, ou le lien ne permet pas de le faire. */
export type FollowEnd =
  | { name: "gone"; reason: GoneReason | "unknown" }
  /** Le lien de suivi a été abîmé : la page le voit sans rien demander au serveur. */
  | { name: "damaged" };

export type FollowPhase = WatchPhase<SecretInfo, FollowEnd>;

export interface FollowState {
  phase: FollowPhase;
}

export interface FollowStore extends Store<FollowState> {
  /** Demande où en est le secret : à l'arrivée, puis à chaque « Vérifier de nouveau ». Vrai s'il attend toujours. */
  check(): Promise<boolean>;
  /** On revient sur l'onglet : la question est reposée si la réponse date un peu. */
  comeBack(): Promise<void>;
  /** Premier clic sur « Effacer » : la page demande de confirmer. */
  askToWithdraw(): void;
  /** Finalement, on garde le secret. */
  keep(): void;
  /** Efface le secret, une fois confirmé. */
  withdraw(): Promise<void>;
}

function reply(answer: SecretState): WatchReply<SecretInfo, FollowEnd> {
  return answer.state === "gone" ? { ended: { name: "gone", reason: answer.reason ?? "unknown" } } : { waiting: answer.info };
}

/** `followed` null : le lien est abîmé, il n'y a rien à demander. */
export function createFollowStore(followed: Followed | null): FollowStore {
  const store = createStore<FollowState>({ phase: followed === null ? { name: "damaged" } : CHECKING });
  const secret = watch<SecretInfo, FollowEnd>(
    { get: () => store.get().phase, set: (phase) => store.set({ phase }) },
    followed === null ? null : { check: async () => reply(await followed.check()), erase: async () => reply(await followed.withdraw()) },
  );
  return {
    ...store,
    check: async () => "waiting" in ((await secret.check()) ?? {}),
    comeBack: () => secret.comeBack(),
    askToWithdraw: () => secret.askToErase(),
    keep: () => secret.keep(),
    withdraw: () => secret.erase(),
  };
}
