/**
 * Retrouver sa propre demande depuis le lien qu'on a envoyé : une passkey, ou une phrase de passe,
 * rend la clé du lien privé (src/crypto/spare-key.ts).
 */
import { type Bytes, CryptoError, openWithPasskey, openWithPassphrase, passphraseLock, type RequestLink } from "../../../../crypto";
import type { RequestGoneReason, SpareKeys } from "../../../../shared/protocol";
import type { PasskeyReader, SpareUnlocker } from "../ports";

/** Les moyens qu'a laissés la personne qui demande. */
export interface Ways {
  /** « elsewhere » : elle a une passkey, mais ce navigateur ne sait pas s'en servir. */
  passkey: boolean | "elsewhere";
  /** « spent » : après trop d'essais faux, elle n'ouvre plus rien. */
  passphrase: boolean | "spent";
}

export type Recovered =
  /** `ownerKey` : la clé de son lien privé. */
  | { state: "found"; ownerKey: Bytes }
  /** Cette passkey n'est pas celle de cette demande. */
  | { state: "other-passkey" }
  /** Ce n'est pas la phrase. À zéro, elle n'ouvre plus rien, même tapée juste. */
  | { state: "wrong-passphrase"; attemptsLeft: number }
  | { state: "gone"; reason: RequestGoneReason | "unknown" };

export interface Recovering {
  /** `spares` : ce que le serveur dit de la demande. */
  waysFor(spares: SpareKeys): Ways;
  withPasskey(spares: SpareKeys): Promise<Recovered>;
  withPassphrase(passphrase: string): Promise<Recovered>;
}

export function createRecovering(keeper: SpareUnlocker, passkeys: PasskeyReader, request: RequestLink): Recovering {
  return {
    waysFor: ({ passkey, passphrase }) => ({
      passkey: passkey !== undefined && (passkeys.available || "elsewhere"),
      passphrase: passphrase === false ? "spent" : passphrase === true,
    }),

    async withPasskey({ passkey: spareKey }) {
      if (spareKey === undefined) throw new RangeError("Aucune passkey pour cette demande");
      const value = await passkeys.read();
      try {
        return { state: "found", ownerKey: await openWithPasskey(request.requestKey, value, spareKey) };
      } catch (error) {
        if (error instanceof CryptoError) return { state: "other-passkey" };
        throw error;
      }
    },

    async withPassphrase(passphrase) {
      const lock = await passphraseLock(request.requestKey, passphrase);
      const reply = await keeper.unlock(request.id, lock.token);
      if (reply.state === "gone") return { state: "gone", reason: reply.reason ?? "unknown" };
      if (reply.state === "wrong") return { state: "wrong-passphrase", attemptsLeft: reply.attemptsLeft };
      return { state: "found", ownerKey: await openWithPassphrase(lock, reply.spareKey) };
    },
  };
}
