/**
 * Demander un secret : créer la demande, en rendre le lien à envoyer et de quoi la retrouver, puis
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
  type OwnerLink,
  ownerToken,
  type RequestLink,
} from "../../../../crypto";
import type { RequestGoneReason, SpareKeys } from "../../../../shared/protocol";
import type { RequestKeeper } from "../ports";

/** Les moyens de retrouver une demande par le lien envoyé, sans avoir gardé l'autre (prepare-return.ts). */
export interface Spares {
  passkey: boolean;
  /** « spent » : après trop d'essais, elle n'ouvre plus rien. */
  passphrase: boolean | "spent";
}

/** Une demande à laquelle personne n'a encore répondu. */
export interface OpenRequest {
  /** À envoyer : il permet de répondre, une seule fois, sans rien lire. */
  link: string;
  /** À garder pour soi : il ouvre la réponse. */
  privateLink: string;
  expiresAt: number;
  spares: Spares;
  /** La plus longue pause que le serveur conseille avant de lui redemander, les jours chargés ; 0 s'il ne conseille rien. */
  pauseMs: number;
  /** Ce que portent ces deux liens. */
  keys: RequestLink & OwnerLink;
}

export type AskReply =
  | { state: "waiting"; request: OpenRequest }
  /** Quelqu'un a répondu. `secret` : le lien du secret déposé, sans l'adresse du site. */
  | { state: "answered"; secret: string; spares: Spares }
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

function sparesOf({ passkey, passphrase }: SpareKeys): Spares {
  return { passkey: passkey !== undefined, passphrase: passphrase === false ? "spent" : passphrase === true };
}

/** Une pause qui ne serait pas un nombre ferait reposer la question sans arrêt : elle ne compte pas. */
function pauseOf(seconds: unknown): number {
  return typeof seconds === "number" && seconds > 0 ? seconds * 1000 : 0;
}

/** `arrived` : la demande dont on a ouvert le lien privé ; null quand elle reste à créer. */
export function createAsking(keeper: RequestKeeper, origin: string, arrived: OwnerLink | null): Asking {
  let owned = arrived;

  async function ours(): Promise<OwnerLink & { token: string }> {
    if (owned === null) throw new RangeError("Aucune demande sur cette page");
    return { ...owned, token: (await ownerToken(owned.ownerKey)).token };
  }

  function waiting(keys: OpenRequest["keys"], expiresAt: number, spares: Spares, pauseMs: number): OpenRequest {
    return {
      link: buildRequestLink(origin, keys),
      privateLink: buildOwnerLink(origin, keys),
      expiresAt,
      spares,
      pauseMs,
      keys,
    };
  }

  async function check(): Promise<AskReply> {
    const { id, ownerKey, token } = await ours();
    const found = await keeper.collect(id, token);
    if (found.state === "gone") return { state: "gone", reason: found.reason ?? "unknown" };
    try {
      const keyring = await openKeyring(ownerKey, found.keyring);
      const spares = sparesOf(found);
      if (found.state === "answered") return { state: "answered", secret: linkFragment(await openAnswer(id, keyring, found.answer)), spares };
      return { state: "waiting", request: waiting({ id, requestKey: keyring.requestKey, ownerKey }, found.expiresAt, spares, pauseOf(found.pauseSeconds)) };
    } catch (error) {
      if (error instanceof CryptoError) return { state: "unreadable" };
      throw error;
    }
  }

  return {
    async create() {
      const { sealed, requestKey, ownerKey } = await newRequest();
      const { id, expiresAt } = await keeper.create(sealed);
      owned = { id, ownerKey };
      return waiting({ id, requestKey, ownerKey }, expiresAt, sparesOf({}), 0);
    },

    check,

    async cancel() {
      const { id, token } = await ours();
      const reply = await keeper.cancel(id, token);
      return reply.state === "gone" ? { state: "gone", reason: reply.reason ?? "unknown" } : check();
    },
  };
}
