import { createStore, type Readable } from "../../../../client/core/store";
import { type Problem, problemOf } from "../../core/problem";
import { EntranceError, type Gatekeeper, type PasskeyDevice, type Refusal } from "./ports";

/** La porte fermée : on arrive, on vient de se déconnecter, ou la session s'est terminée d'elle-même. */
export type DoorStep =
  | "closed"
  | "left"
  | "expired"
  /** Le lien qu'on a ouvert permet de créer la passkey. */
  | "creating";

export interface EntranceState {
  readonly step: DoorStep | "open";
  /** On attend la passkey ou, porte ouverte, la fin de la session. */
  readonly busy: boolean;
  /** Pourquoi le dernier essai n'a rien changé. */
  readonly problem: Refusal | Problem | null;
}

export interface EntranceStore extends Readable<EntranceState> {
  /** Montre la passkey. */
  enter(): Promise<void>;
  /** Crée la passkey avec le code du lien ; `name` : celui sous lequel elle sera gardée. */
  create(name: string): Promise<void>;
  leave(): Promise<void>;
  /** Le Worker ne reconnaît plus la session. */
  expire(): void;
}

/** Un lien de création passe avant une session ouverte : c'est lui qu'on vient d'ouvrir. */
function arrival(open: boolean, code: string | null): EntranceState["step"] {
  if (code !== null) return "creating";
  return open ? "open" : "closed";
}

export function createEntranceStore(gatekeeper: Gatekeeper, device: PasskeyDevice, { open, code }: { open: boolean; code: string | null }): EntranceStore {
  const store = createStore<EntranceState>({ step: arrival(open, code), busy: false, problem: null });

  /** Un seul essai à la fois ; `next` : où il mène s'il aboutit. */
  async function attempt(next: EntranceState["step"], run: () => Promise<void>): Promise<void> {
    if (store.get().busy) return;
    store.set((state) => ({ ...state, busy: true, problem: null }));
    try {
      await run();
      store.set({ step: next, busy: false, problem: null });
    } catch (error) {
      const problem = error instanceof EntranceError ? error.refusal : problemOf(error);
      // Un lien qui ne vaut plus ne mène nulle part : reste à entrer avec la passkey.
      store.set(({ step }) => ({ step: problem === "link-over" ? "closed" : step, busy: false, problem }));
    }
  }

  return {
    ...store,
    enter: () =>
      attempt("open", async () => {
        const challenge = await gatekeeper.challenge();
        const signed = await device.sign(challenge);
        try {
          await gatekeeper.enter(signed);
        } catch (error) {
          if (error instanceof EntranceError && error.refusal === "unknown-passkey") device.forget(challenge.rpId, signed.id);
          throw error;
        }
      }),
    create: (name) =>
      attempt("open", async () => {
        if (code === null) throw new EntranceError("link-over");
        const created = await device.create(await gatekeeper.challenge(code), name);
        await gatekeeper.create(code, created);
      }),
    leave: () => attempt("left", () => gatekeeper.leave()),
    expire() {
      if (store.get().step === "open") store.set({ step: "expired", busy: false, problem: null });
    },
  };
}
