/** La porte et l'appareil, sans Worker ni passkey : de quoi voir l'entrée, et chacun de ses refus. */
import { type Problem, SourceError } from "../core/problem";
import { type Challenge, EntranceError, type Gatekeeper, type NewPasskey, type PasskeyDevice, type Refusal, type SignedChallenge } from "../features/entrance/ports";

/** Le temps de montrer son visage, ou de poser son doigt. */
const GESTURE_MS = 1400;

/** Il laisse entrer quiconque montre sa passkey. */
export class MemoryGatekeeper implements Gatekeeper {
  challenge(): Promise<Challenge> {
    return Promise.resolve({ challenge: "", rpId: window.location.hostname });
  }

  enter(): Promise<void> {
    return Promise.resolve();
  }

  create(): Promise<void> {
    return Promise.resolve();
  }

  leave(): Promise<void> {
    return Promise.resolve();
  }
}

/** Chaque essai réussit, sauf les premiers : ils donnent un à un les refus demandés. */
export class MemoryDevice implements PasskeyDevice {
  private readonly refusals: (Refusal | Problem)[];

  constructor(refusals: readonly (Refusal | Problem)[]) {
    this.refusals = [...refusals];
  }

  async sign(): Promise<SignedChallenge> {
    await this.gesture();
    return { id: "", authenticatorData: "", clientData: "", signature: "" };
  }

  async create(): Promise<NewPasskey> {
    await this.gesture();
    return { attestation: "", clientData: "" };
  }

  forget(): void {
    // Aucun trousseau à prévenir.
  }

  private async gesture(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, GESTURE_MS));
    const refusal = this.refusals.shift();
    if (refusal !== undefined) throw typeof refusal === "string" ? new EntranceError(refusal) : new SourceError(refusal);
  }
}
