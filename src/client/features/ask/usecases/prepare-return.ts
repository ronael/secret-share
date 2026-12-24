/**
 * Pouvoir retrouver sa demande par le lien qu'on a envoyé, sans garder le lien privé : le serveur
 * reçoit un double de sa clé, chiffré pour une passkey ou pour une phrase de passe
 * (src/crypto/spare-key.ts). La page de réponse s'en sert ensuite (answer/usecases/recover-request.ts).
 */
import { ownerToken, passphraseLength, passphraseLock, sealForPasskey, sealForPassphrase } from "../../../../crypto";
import { projectConfig } from "../../../../project/config/index";
import type { RequestGoneReason, SpareKey } from "../../../../shared/protocol";
import type { PasskeyMaker, SpareKeeper } from "../ports";
import type { OpenRequest } from "./ask-secret";

export type Prepared =
  | { state: "kept" }
  /** Cette phrase se devinerait trop vite, alors qu'elle rend à elle seule la demande à qui a le lien envoyé. */
  | { state: "too-short" }
  | { state: "gone"; reason: RequestGoneReason | "unknown" };

export interface Returning {
  /** Ce navigateur sait se servir d'une passkey. */
  readonly takesPasskeys: boolean;
  withPasskey(request: OpenRequest): Promise<Prepared>;
  withPassphrase(request: OpenRequest, passphrase: string): Promise<Prepared>;
}

export function createReturning(keeper: SpareKeeper, passkeys: PasskeyMaker): Returning {
  async function leave({ id, ownerKey }: OpenRequest["keys"], spare: SpareKey): Promise<Prepared> {
    const { token } = await ownerToken(ownerKey);
    const reply = await keeper.keepSpareKey(id, { token, ...spare });
    return reply.state === "gone" ? { state: "gone", reason: reply.reason ?? "unknown" } : { state: "kept" };
  }

  return {
    takesPasskeys: passkeys.available,

    async withPasskey({ keys }) {
      const value = await passkeys.own();
      return leave(keys, { kind: "passkey", spareKey: await sealForPasskey(keys.requestKey, value, keys.ownerKey) });
    },

    async withPassphrase({ keys }, passphrase) {
      if (passphraseLength(passphrase) < projectConfig.crypto.passphraseAdvisedLength) return { state: "too-short" };
      const lock = await passphraseLock(keys.requestKey, passphrase);
      return leave(keys, { kind: "passphrase", spareKey: await sealForPassphrase(lock, keys.ownerKey), tokenHash: lock.tokenHash });
    },
  };
}
