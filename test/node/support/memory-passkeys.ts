/** Un gestionnaire de passkeys en mémoire. Deux gestionnaires ne partagent rien, comme ceux de deux personnes. */
import { type PasskeyRefusal, PasskeyError } from "../../../src/client/core/passkey";
import type { PasskeyReader } from "../../../src/client/features/answer/ports";
import type { PasskeyMaker } from "../../../src/client/features/ask/ports";
import { type Bytes, PASSKEY_VALUE_BYTES } from "../../../src/crypto";

export class MemoryPasskeys implements PasskeyMaker, PasskeyReader {
  available = true;
  /** Le prochain essai de la personne finit ainsi. */
  refuseNext: PasskeyRefusal | null = null;
  /** Combien de fois une fenêtre s'est ouverte. */
  asked = 0;
  private value: Bytes | null = null;

  async own(): Promise<Bytes> {
    this.open();
    this.value ??= crypto.getRandomValues(new Uint8Array(PASSKEY_VALUE_BYTES));
    return this.value;
  }

  async read(): Promise<Bytes> {
    this.open();
    if (this.value === null) throw new PasskeyError("cancelled");
    return this.value;
  }

  private open(): void {
    this.asked += 1;
    const refusal = this.refuseNext;
    this.refuseNext = null;
    if (refusal !== null) throw new PasskeyError(refusal);
  }
}
