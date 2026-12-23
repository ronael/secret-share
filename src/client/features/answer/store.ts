import { createStore, type Store } from "../../core/store";
import { CHECKING, watch, type WatchPhase, type WatchProblem, watchProblem, type WatchReply } from "../../core/watch";
import type { Answering, ClosedReason, Deposit, RequestState } from "./usecases/answer-request";

/** On ne peut pas, ou plus, répondre. */
export type AnswerEnd =
  /** `lost` : un secret était prêt à partir, et n'est pas arrivé. */
  | { name: "closed"; reason: ClosedReason; lost: boolean }
  /** Le serveur ne présente pas la clé de la personne qui a envoyé ce lien. */
  | { name: "unsafe" }
  /** Le lien a été abîmé en route : la page le voit sans rien demander au serveur. */
  | { name: "damaged" };

/** Le secret est déposé, mais rien ne dit que la personne qui l'attend en ait le lien. */
export interface Undelivered {
  name: "undelivered";
  problem: WatchProblem;
  trying: boolean;
}

/** « waiting » : la demande attend, et on écrit sa réponse. */
export type AnswerPhase = WatchPhase<{ expiresAt: number }, { name: "delivering" } | { name: "delivered" } | Undelivered | AnswerEnd>;

export interface AnswerState {
  phase: AnswerPhase;
}

export interface AnswerStore extends Store<AnswerState> {
  /** La demande attend-elle encore ? À l'arrivée, puis à chaque « Réessayer ». */
  check(): Promise<void>;
  /** On revient sur l'onglet : quelqu'un a pu répondre entre-temps, inutile alors de finir d'écrire. */
  comeBack(): Promise<void>;
  /** Le secret est déposé : sa réponse part vers la personne qui l'attend. */
  deliver(deposit: Deposit): Promise<void>;
  /** Un nouvel essai, quand l'envoi n'a pas été confirmé. */
  retry(): Promise<void>;
}

/** Une coupure d'un instant se répare d'elle-même : la page ne la signale qu'au bout de ces essais. */
export const DELIVERY_ATTEMPTS = 3;
export const DELIVERY_PAUSE_MS = 1500;

function reply(found: RequestState): WatchReply<{ expiresAt: number }, AnswerEnd> {
  switch (found.state) {
    case "waiting":
      return { waiting: { expiresAt: found.expiresAt } };
    case "closed":
      return { ended: { name: "closed", reason: found.reason, lost: false } };
    case "unsafe":
      return { ended: { name: "unsafe" } };
  }
}

/** `answering` null : le lien est abîmé, il n'y a personne à qui répondre. */
export function createAnswerStore(answering: Answering | null): AnswerStore {
  const store = createStore<AnswerState>({ phase: answering === null ? { name: "damaged" } : CHECKING });
  const show = (phase: AnswerPhase) => store.set({ phase });
  const request = watch<{ expiresAt: number }, { name: "delivering" } | { name: "delivered" } | Undelivered | AnswerEnd>(
    { get: () => store.get().phase, set: show },
    answering === null ? null : { check: async () => reply(await answering.check()) },
  );
  let deposited: Deposit | null = null;

  async function send(attemptsLeft: number): Promise<AnswerPhase> {
    if (answering === null || deposited === null) return store.get().phase;
    try {
      const outcome = await answering.deliver(deposited);
      return outcome === "delivered" ? { name: "delivered" } : { name: "closed", reason: outcome, lost: true };
    } catch (error) {
      const problem = watchProblem(error);
      if (problem !== "network" || attemptsLeft <= 1) return { name: "undelivered", problem, trying: false };
      await new Promise((resolve) => setTimeout(resolve, DELIVERY_PAUSE_MS));
      return send(attemptsLeft - 1);
    }
  }

  return {
    ...store,

    async check() {
      await request.check();
    },
    comeBack: () => (store.get().phase.name === "unreachable" ? request.comeBack() : request.refresh()),

    async deliver(deposit) {
      deposited = deposit;
      // La demande a pu prendre fin pendant qu'on chiffrait : la page le dit déjà, et l'envoi ne sert plus qu'à effacer le secret.
      if (store.get().phase.name === "waiting") show({ name: "delivering" });
      show(await send(DELIVERY_ATTEMPTS));
    },

    async retry() {
      const { phase } = store.get();
      if (phase.name !== "undelivered" || phase.trying) return;
      show({ ...phase, trying: true });
      show(await send(DELIVERY_ATTEMPTS));
    },
  };
}
