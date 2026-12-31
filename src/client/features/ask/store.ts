import type { RequestGoneReason } from "../../../shared/protocol";
import { type CreationProblem, creationProblem } from "../../core/creation-problem";
import { ApiError } from "../../core/http";
import { PasskeyError, type PasskeyRefusal } from "../../core/passkey";
import { REPEAT_LAST_MS } from "../../core/repeat";
import { createStore, type Readable, type Store } from "../../core/store";
import { CHECKING, FRESH_MS, type Waiting as WaitingFor, watch, type WatchPhase, type WatchProblem, watchProblem, type WatchReply } from "../../core/watch";
import type { AskReply, Asking, OpenRequest, Spares } from "./usecases/ask-secret";
import type { Prepared, Returning } from "./usecases/prepare-return";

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
  spares: Spares;
}

export type AskPhase = WatchPhase<OpenRequest, Start | Answered | AskEnd>;

/** Un moyen de retrouver la demande par le lien envoyé, sans avoir gardé le lien privé. */
export type Spare = keyof Spares;
/** « used-up » : cette phrase a usé ses essais, ou cette demande n'accepte plus aucun moyen. Le serveur ne dit pas lequel des deux. */
export type SpareProblem = WatchProblem | PasskeyRefusal | "too-short" | "used-up";

/** Le moyen qu'on ajoute ; `problem` : pourquoi le dernier essai n'a pas abouti. */
export interface Adding {
  spare: Spare;
  busy: boolean;
  problem: SpareProblem | null;
}

export interface AskState {
  phase: AskPhase;
  /** La demande vient d'être créée ici : il reste à en envoyer le lien. */
  fresh: boolean;
  /** Le lien privé est copié, ou c'est par lui qu'on est arrivé. */
  copied: boolean;
  /** C'est par lui qu'on est arrivé. Si quelqu'un l'a donné, il lira la réponse aussi : la page le dit. */
  byPrivateLink: boolean;
  adding: Adding | null;
}

function sparesIn(phase: AskPhase): Spares | null {
  if (phase.name === "waiting") return phase.info.spares;
  return phase.name === "answered" ? phase.spares : null;
}

/**
 * On a de quoi revenir sans cet onglet : le lien privé, une passkey, ou une phrase de passe qui ouvre
 * encore. Cela peut cesser d'être vrai : qui a le lien envoyé peut user les essais de la phrase.
 */
export function hasWayBack({ phase, copied }: AskState): boolean {
  const spares = sparesIn(phase);
  return copied || (spares !== null && (spares.passkey || spares.passphrase === true));
}

/**
 * La plus longue pause avant que la page redemande d'elle-même : la sienne, ou celle que le serveur vient de
 * conseiller. Une question restée sans réponse n'en coûte pas une longue de plus, et aucune ne mène au-delà de la
 * fin de la demande.
 */
export function longestPause({ phase }: AskState): number {
  if (phase.name !== "waiting") return REPEAT_LAST_MS;
  const { checkedAt, info } = phase;
  const now = Date.now();
  return Math.max(REPEAT_LAST_MS, now - checkedAt < FRESH_MS ? Math.min(info.pauseMs, info.expiresAt - now) : 0);
}

/**
 * Ouvre la réponse quand elle arrive, une seule fois : la demande peut encore changer ensuite, quand une
 * passkey finit de s'ajouter par exemple, et l'ouvrir de nouveau remplacerait le secret lu par « déjà ouvert ».
 * `alone` : on n'a rien d'autre que cet onglet pour la retrouver.
 */
export function whenAnswered(store: Readable<AskState>, open: (answer: { secret: string; alone: boolean }) => void): void {
  const stop = store.subscribe((state) => {
    if (state.phase.name !== "answered") return;
    stop();
    open({ secret: state.phase.secret, alone: !hasWayBack(state) });
  });
}

export interface AskStore extends Store<AskState> {
  /** Ce navigateur sait se servir d'une passkey. */
  readonly takesPasskeys: boolean;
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
  /** Pouvoir revenir avec une passkey. Vrai si c'est fait. */
  addPasskey(): Promise<boolean>;
  /** Pouvoir revenir avec cette phrase de passe. Vrai si c'est fait. */
  addPassphrase(passphrase: string): Promise<boolean>;
  /** La phrase change, ou l'on renonce : ce qui n'allait pas ne vaut plus. */
  forgetProblem(): void;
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
      return { ended: { name: "answered", secret: answer.secret, spares: answer.spares } };
    case "gone":
      return { ended: { name: "gone", reason: answer.reason } };
    case "unreadable":
      return { ended: { name: "unreadable" } };
  }
}

function withSpare(phase: AskPhase, spare: Spare): AskPhase {
  if (phase.name !== "waiting") return phase;
  const { info } = phase;
  return { ...phase, info: { ...info, spares: { ...info.spares, [spare]: true } } };
}

/** Ce que fait la page d'une demande : l'envoyer et attendre la réponse, puis préparer de quoi y revenir. */
export interface AskActions {
  asking: Asking;
  returning: Returning;
}

/**
 * `arrival` : ce qu'on vient faire ici. « start » : créer une demande. « link » : en retrouver une par son
 * lien privé. « return » : retrouver la sienne, dont l'onglet se souvient, ou qu'une passkey ou une phrase de
 * passe a rendue. Sinon, pourquoi ce lien ne sert à rien. `copied` : on a déjà son lien privé.
 */
export function createAskStore({ asking, returning }: AskActions, arrival: "start" | "link" | "return" | "damaged" | "exposed", copied = arrival === "link"): AskStore {
  const phases: Record<typeof arrival, AskPhase> = {
    start: { name: "start", creating: false, problem: null },
    link: CHECKING,
    return: CHECKING,
    damaged: { name: "damaged" },
    exposed: { name: "exposed" },
  };
  const store = createStore<AskState>({ phase: phases[arrival], fresh: false, copied, byPrivateLink: arrival === "link", adding: null });
  const show = (phase: AskPhase) => store.set((state) => ({ ...state, phase }));
  let taken = false;
  /** Combien de moyens de revenir ont été ajoutés sur cette page. */
  let added = 0;
  const request = watch<OpenRequest, Start | Answered | AskEnd>(
    { get: () => store.get().phase, set: show },
    { check: async () => reply(await upToDate()), erase: async () => reply(await asking.cancel()) },
  );

  /** Où en est la demande. Si un moyen de revenir s'est ajouté pendant la question, la réponse l'ignore peut-être : on la repose. */
  async function upToDate(): Promise<AskReply> {
    const before = added;
    const answer = await asking.check();
    return before === added ? answer : upToDate();
  }

  async function add(spare: Spare, work: (waitingFor: OpenRequest) => Promise<Prepared>): Promise<boolean> {
    const { phase, adding } = store.get();
    if (phase.name !== "waiting" || adding?.busy === true) return false;
    const say = (problem: SpareProblem) => {
      store.set((state) => ({ ...state, adding: { spare, busy: false, problem } }));
      return false;
    };
    store.set((state) => ({ ...state, adding: { spare, busy: true, problem: null } }));
    try {
      const prepared = await work(phase.info);
      if (prepared.state === "too-short") return say("too-short");
      if (prepared.state === "gone") {
        store.set((state) => ({ ...state, adding: null, phase: { name: "gone", reason: prepared.reason } }));
        return false;
      }
      added += 1;
      // Entre-temps, la réponse a pu arriver, ou l'heure affichée changer : seul ce moyen-là s'ajoute.
      store.set((state) => ({ ...state, adding: null, phase: withSpare(state.phase, spare) }));
      return true;
    } catch (error) {
      if (error instanceof PasskeyError) return say(error.refusal);
      return say(error instanceof ApiError && error.code === "conflict" ? "used-up" : watchProblem(error));
    }
  }

  return {
    ...store,
    takesPasskeys: returning.takesPasskeys,

    async create() {
      const { phase } = store.get();
      if (phase.name !== "start" || phase.creating) return;
      show({ name: "start", creating: true, problem: null });
      try {
        const info = await asking.create();
        store.set({
          phase: { name: "waiting", info, checkedAt: Date.now(), asking: null, confirmingSince: null, failure: null },
          fresh: true,
          copied: false,
          byPrivateLink: false,
          adding: null,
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
    linkKept: () => store.set((state) => (state.copied ? state : { ...state, copied: true })),
    addPasskey: () => add("passkey", (waitingFor) => returning.withPasskey(waitingFor)),
    addPassphrase: (passphrase) => add("passphrase", (waitingFor) => returning.withPassphrase(waitingFor, passphrase)),
    forgetProblem: () => store.set((state) => (state.adding === null || state.adding.busy ? state : { ...state, adding: null })),
    askToCancel: () => request.askToErase(),
    keep: () => request.keep(),
    cancel: () => request.erase(),
  };
}
