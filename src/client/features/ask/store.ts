import type { RequestGoneReason } from "../../../shared/protocol";
import { type CreationProblem, creationProblem } from "../../core/creation-problem";
import { createStore, type Store } from "../../core/store";
import { CHECKING, type Waiting as WaitingFor, watch, type WatchPhase, type WatchReply } from "../../core/watch";
import type { AskReply, Asking, OpenRequest } from "./usecases/ask-secret";

/** Personne n'a encore répondu. */
export type Waiting = WaitingFor<OpenRequest>;

/** Rien n'est encore demandé. */
export interface Start {
  name: "start";
  creating: boolean;
  problem: CreationProblem | null;
}

/** Il n'y a plus de réponse à attendre, ou le lien privé ne permet pas de le faire. */
export type AskEnd =
  | { name: "gone"; reason: RequestGoneReason | "unknown" }
  /** La réponse, ou ce que garde le serveur, ne se déchiffre pas avec ce lien. */
  | { name: "unreadable" }
  /** Le lien privé a été abîmé en route : la page le voit sans rien demander au serveur. */
  | { name: "damaged" }
  /** Une application a mis sa clé dans l'adresse, qui est partie au serveur. */
  | { name: "exposed" };

/** Quelqu'un a répondu : la page d'ouverture prend la suite. `secret` : le lien à ouvrir, sans l'adresse du site. */
export interface Answered {
  name: "answered";
  secret: string;
}

export type AskPhase = WatchPhase<OpenRequest, Start | Answered | AskEnd>;

export interface AskState {
  phase: AskPhase;
  /** La demande vient d'être créée ici : il reste à en envoyer le lien. */
  fresh: boolean;
  /** On a de quoi revenir : le lien privé est copié, ou c'est par lui qu'on est arrivé. */
  kept: boolean;
}

export interface AskStore extends Store<AskState> {
  create(): Promise<void>;
  /** Demande où en est la réponse : à l'arrivée, puis à chaque « Vérifier de nouveau ». Vrai si on l'attend toujours. */
  check(): Promise<boolean>;
  /** La page redemande d'elle-même, sans le montrer. */
  refresh(): Promise<void>;
  /** On revient sur l'onglet, sans doute après avoir envoyé le lien : la question est reposée si la réponse date un peu. */
  comeBack(): Promise<void>;
  /** Le lien à envoyer est copié ou partagé. */
  linkTaken(): void;
  /** Le lien privé est copié : on peut quitter la page. */
  linkKept(): void;
  /** Premier clic sur « Annuler » : la page demande de confirmer. */
  askToCancel(): void;
  /** Finalement, on garde la demande. */
  keep(): void;
  /** Annule la demande, une fois confirmé. */
  cancel(): Promise<void>;
}

function reply(answer: AskReply): WatchReply<OpenRequest, Answered | AskEnd> {
  switch (answer.state) {
    case "waiting":
      return { waiting: answer.request };
    case "answered":
      return { ended: { name: "answered", secret: answer.secret } };
    case "gone":
      return { ended: { name: "gone", reason: answer.reason } };
    case "unreadable":
      return { ended: { name: "unreadable" } };
  }
}

/**
 * `arrival` : ce qu'on vient faire ici. « start » : créer une demande. « return » : retrouver la
 * sienne, par son lien privé ou parce que l'onglet s'en souvient. Sinon, pourquoi ce lien ne sert à
 * rien. `kept` : on a de quoi revenir sans cet onglet.
 */
export function createAskStore(asking: Asking, arrival: "start" | "return" | "damaged" | "exposed", kept = arrival === "return"): AskStore {
  const phases: Record<typeof arrival, AskPhase> = {
    start: { name: "start", creating: false, problem: null },
    return: CHECKING,
    damaged: { name: "damaged" },
    exposed: { name: "exposed" },
  };
  const store = createStore<AskState>({ phase: phases[arrival], fresh: false, kept });
  const show = (phase: AskPhase) => store.set((state) => ({ ...state, phase }));
  let taken = false;
  const request = watch<OpenRequest, Start | Answered | AskEnd>(
    { get: () => store.get().phase, set: show },
    { check: async () => reply(await asking.check()), erase: async () => reply(await asking.cancel()) },
  );

  return {
    ...store,

    async create() {
      const { phase } = store.get();
      if (phase.name !== "start" || phase.creating) return;
      show({ name: "start", creating: true, problem: null });
      try {
        const info = await asking.create();
        store.set({
          phase: { name: "waiting", info, checkedAt: Date.now(), asking: null, confirmingSince: null, failure: null },
          fresh: true,
          kept: false,
        });
      } catch (error) {
        show({ name: "start", creating: false, problem: creationProblem(error) });
      }
    },

    check: async () => "waiting" in ((await request.check()) ?? {}),
    refresh: () => request.refresh(),
    comeBack() {
      if (taken) store.set((state) => (state.fresh ? { ...state, fresh: false } : state));
      return request.comeBack();
    },
    linkTaken() {
      taken = true;
    },
    linkKept: () => store.set((state) => (state.kept ? state : { ...state, kept: true })),
    askToCancel: () => request.askToErase(),
    keep: () => request.keep(),
    cancel: () => request.erase(),
  };
}
