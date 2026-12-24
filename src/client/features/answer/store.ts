import type { Bytes } from "../../../crypto";
import type { SpareKeys } from "../../../shared/protocol";
import { PasskeyError, type PasskeyRefusal } from "../../core/passkey";
import { createStore, type Store } from "../../core/store";
import { CHECKING, watch, type WatchPhase, type WatchProblem, watchProblem, type WatchReply } from "../../core/watch";
import type { Answering, ClosedReason, Deposit, RequestState } from "./usecases/answer-request";
import type { Recovered, Recovering, Ways } from "./usecases/recover-request";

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

/** C'est sa propre demande : la page qui l'attend prend la suite. `ownerKey` : la clé de son lien privé. */
export interface Recognized {
  name: "recognized";
  ownerKey: Bytes;
}

type OwnPhase = { name: "delivering" } | { name: "delivered" } | Undelivered | Recognized | AnswerEnd;

/** « waiting » : la demande attend, et on écrit sa réponse. */
export type AnswerPhase = WatchPhase<{ expiresAt: number }, OwnPhase>;

export type ClaimProblem =
  | { name: WatchProblem | PasskeyRefusal | "other-passkey" }
  /** À zéro, la phrase n'ouvre plus rien. */
  | { name: "wrong-passphrase"; attemptsLeft: number };

/** On dit que cette demande est la sienne. `problem` : pourquoi le dernier essai n'a pas abouti. */
export interface Claim {
  way: keyof Ways;
  busy: boolean;
  problem: ClaimProblem | null;
}

export interface AnswerState {
  phase: AnswerPhase;
  /** De quoi reconnaître la personne qui a fait la demande, si elle en a laissé le moyen. */
  ways: Ways;
  claim: Claim | null;
}

/** Qui a fait la demande a laissé de quoi la retrouver ici ; ou il reste à lui dire pourquoi cela n'ouvre plus rien. */
export function isClaimable({ ways, claim }: AnswerState): boolean {
  return ways.passkey !== false || ways.passphrase !== false || claim !== null;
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
  /** C'est sa demande : sa passkey le prouve. */
  claimWithPasskey(): Promise<void>;
  /** C'est sa demande : sa phrase de passe le prouve. */
  claimWithPassphrase(passphrase: string): Promise<void>;
  /** La phrase change : ce qui n'allait pas ne vaut plus. */
  forgetProblem(): void;
}

/** Une coupure ou une panne d'un instant se répare d'elle-même : la page ne la signale qu'au bout de ces essais. */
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

/** Ce qu'on peut faire du lien reçu : y répondre, ou, s'il est de soi, retrouver sa demande. */
export interface RequestActions {
  answering: Answering;
  recovering: Recovering;
}

/** `actions` null : le lien est abîmé, il n'y a personne à qui répondre. */
export function createAnswerStore(actions: RequestActions | null): AnswerStore {
  const answering = actions?.answering ?? null;
  const store = createStore<AnswerState>({
    phase: actions === null ? { name: "damaged" } : CHECKING,
    ways: { passkey: false, passphrase: false },
    claim: null,
  });
  const show = (phase: AnswerPhase) => store.set((state) => ({ ...state, phase }));
  let spares: SpareKeys = {};
  const request = watch<{ expiresAt: number }, OwnPhase>(
    { get: () => store.get().phase, set: show },
    actions === null ? null : { check: () => ask(actions) },
  );
  let deposited: Deposit | null = null;

  async function ask(on: RequestActions): Promise<WatchReply<{ expiresAt: number }, AnswerEnd>> {
    const found = await on.answering.check();
    if (found.state !== "unsafe") {
      spares = found.spares;
      store.set((state) => ({ ...state, ways: on.recovering.waysFor(found.spares) }));
    }
    return reply(found);
  }

  async function claim(way: keyof Ways, prove: (recovering: Recovering) => Promise<Recovered>): Promise<void> {
    if (actions === null || store.get().claim?.busy === true) return;
    const say = (problem: ClaimProblem) => store.set((state) => ({ ...state, claim: { way, busy: false, problem } }));
    store.set((state) => ({ ...state, claim: { way, busy: true, problem: null } }));
    try {
      const found = await prove(actions.recovering);
      switch (found.state) {
        case "found":
          return show({ name: "recognized", ownerKey: found.ownerKey });
        case "gone":
          store.set((state) => ({ ...state, claim: null }));
          return show({ name: "closed", reason: found.reason, lost: false });
        case "wrong-passphrase":
          // Au dernier essai, le serveur a effacé ce que cette phrase ouvrait : la page n'en demande plus.
          if (found.attemptsLeft === 0) store.set((state) => ({ ...state, ways: { ...state.ways, passphrase: "spent" } }));
          return say({ name: found.state, attemptsLeft: found.attemptsLeft });
        default:
          return say({ name: found.state });
      }
    } catch (error) {
      say({ name: error instanceof PasskeyError ? error.refusal : watchProblem(error) });
    }
  }

  async function send(attemptsLeft: number): Promise<AnswerPhase> {
    if (answering === null || deposited === null) return store.get().phase;
    try {
      const outcome = await answering.deliver(deposited);
      return outcome === "delivered" ? { name: "delivered" } : { name: "closed", reason: outcome, lost: true };
    } catch (error) {
      const problem = watchProblem(error);
      const passing = problem === "network" || problem === "server";
      if (!passing || attemptsLeft <= 1) return { name: "undelivered", problem, trying: false };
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

    claimWithPasskey: () => claim("passkey", (recovering) => recovering.withPasskey(spares)),
    claimWithPassphrase: (passphrase) => claim("passphrase", (recovering) => recovering.withPassphrase(passphrase)),
    forgetProblem: () => store.set((state) => (state.claim === null || state.claim.busy ? state : { ...state, claim: null })),
  };
}
