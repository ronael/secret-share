/**
 * Demander un secret : créer la demande, en rendre le lien à envoyer et le lien à garder, puis
 * attendre la réponse, qui n'est que le lien d'un secret ordinaire, à ouvrir comme les autres.
 */
import {
  buildOwnerLink,
  buildRequestLink,
  CryptoError,
  linkFragment,
  newRequest,
  openAnswer,
  openKeyring,
  ownerToken,
  type RequestLink,
} from "../../../../crypto";
import type { RequestGoneReason } from "../../../../shared/protocol";
import type { RequestKeeper } from "../ports";

/** Une demande à laquelle personne n'a encore répondu. */
export interface OpenRequest {
  /** À envoyer : il permet de répondre, une seule fois, et de rien lire. */
  link: string;
  /** À garder pour soi : lui seul ouvre la réponse. */
  privateLink: string;
  expiresAt: number;
}

export type AskReply =
  | { state: "waiting"; request: OpenRequest }
  /** Quelqu'un a répondu. `secret` : le lien du secret déposé, sans l'adresse du site. */
  | { state: "answered"; secret: string }
  | { state: "gone"; reason: RequestGoneReason | "unknown" }
  /** Ce que garde le serveur ne se déchiffre pas avec ce lien. */
  | { state: "unreadable" };

export interface Asking {
  create(): Promise<OpenRequest>;
  /** Où en est la demande de cette page. */
  check(): Promise<AskReply>;
  /** L'annule. Trop tard si quelqu'un vient de répondre : sa réponse est alors rendue. */
  cancel(): Promise<AskReply>;
}

/** `arrived` : la demande dont on a ouvert le lien privé ; null quand elle reste à créer. */
export function createAsking(keeper: RequestKeeper, origin: string, arrived: RequestLink | null): Asking {
  let owned = arrived;

  async function ours(): Promise<RequestLink & { token: string }> {
    if (owned === null) throw new RangeError("Aucune demande sur cette page");
    return { ...owned, token: (await ownerToken(owned.key)).token };
  }

  async function check(): Promise<AskReply> {
    const { id, key, token } = await ours();
    const found = await keeper.collect(id, token);
    if (found.state === "gone") return { state: "gone", reason: found.reason ?? "unknown" };
    try {
      const keyring = await openKeyring(key, found.keyring);
      if (found.state === "answered") return { state: "answered", secret: linkFragment(await openAnswer(id, keyring, found.answer)) };
      const link = buildRequestLink(origin, { id, key: keyring.requestKey });
      return { state: "waiting", request: { link, privateLink: buildOwnerLink(origin, { id, key }), expiresAt: found.expiresAt } };
    } catch (error) {
      if (error instanceof CryptoError) return { state: "unreadable" };
      throw error;
    }
  }

  return {
    async create() {
      const { sealed, requestKey, ownerKey } = await newRequest();
      const { id, expiresAt } = await keeper.create(sealed);
      owned = { id, key: ownerKey };
      return { link: buildRequestLink(origin, { id, key: requestKey }), privateLink: buildOwnerLink(origin, owned), expiresAt };
    },

    check,

    async cancel() {
      const { id, token } = await ours();
      const reply = await keeper.cancel(id, token);
      return reply.state === "gone" ? { state: "gone", reason: reply.reason ?? "unknown" } : check();
    },
  };
}
