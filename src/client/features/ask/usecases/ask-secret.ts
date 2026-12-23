/**
 * Demander un secret : créer la demande, en rendre le lien à envoyer et de quoi la retrouver, puis
 * attendre la réponse, qui n'est que le lien d'un secret ordinaire, à ouvrir comme les autres.
 */
import {
  buildOwnerLink,
  buildRequestLink,
  type Bytes,
  CryptoError,
  linkFragment,
  newRequest,
  openAnswer,
  openKeyring,
  ownerToken,
  passphraseLength,
  passphraseLock,
  type RequestLink,
  sealForPasskey,
  sealForPassphrase,
} from "../../../../crypto";
import { projectConfig } from "../../../../project/config/index";
import type { RequestGoneReason, SpareKey, SpareKeys } from "../../../../shared/protocol";
import type { PasskeyMaker, RequestKeeper } from "../ports";

/** Une demande à laquelle personne n'a encore répondu. */
export interface OpenRequest {
  /** À envoyer : il permet de répondre, une seule fois, et de rien lire. */
  link: string;
  /** À garder pour soi : il ouvre la réponse. */
  privateLink: string;
  expiresAt: number;
  /** Les moyens de la retrouver par le lien envoyé, sans avoir gardé l'autre. */
  spares: { passkey: boolean; passphrase: boolean };
}

export type AskReply =
  | { state: "waiting"; request: OpenRequest }
  /** Quelqu'un a répondu. `secret` : le lien du secret déposé, sans l'adresse du site. */
  | { state: "answered"; secret: string }
  | { state: "gone"; reason: RequestGoneReason | "unknown" }
  /** Ce que garde le serveur ne se déchiffre pas avec ce lien. */
  | { state: "unreadable" };

/** « too-short » : cette phrase se devinerait trop vite, alors qu'elle rend à elle seule la demande à qui a son lien. */
export type Spared = { state: "kept" } | { state: "too-short" } | Extract<AskReply, { state: "gone" }>;

export interface Asking {
  /** Ce navigateur sait se servir d'une passkey. */
  readonly takesPasskeys: boolean;
  create(): Promise<OpenRequest>;
  /** Où en est la demande de cette page. */
  check(): Promise<AskReply>;
  /** L'annule. Trop tard si quelqu'un vient de répondre : sa réponse est alors rendue. */
  cancel(): Promise<AskReply>;
  /** Pouvoir la retrouver avec une passkey. */
  addPasskey(): Promise<Spared>;
  /** Pouvoir la retrouver avec cette phrase de passe. */
  addPassphrase(passphrase: string): Promise<Spared>;
}

const sparesOf = ({ passkey, passphrase }: SpareKeys) => ({ passkey: passkey !== undefined, passphrase: passphrase === true });

/** `arrived` : la demande dont on a ouvert le lien privé ; null quand elle reste à créer. */
export function createAsking(keeper: RequestKeeper, passkeys: PasskeyMaker, origin: string, arrived: RequestLink | null): Asking {
  let owned = arrived;
  /** La clé du lien envoyé : tirée à la création, ou relue dans le trousseau. */
  let requestKey: Bytes | null = null;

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
      requestKey = keyring.requestKey;
      if (found.state === "answered") return { state: "answered", secret: linkFragment(await openAnswer(id, keyring, found.answer)) };
      const link = buildRequestLink(origin, { id, key: keyring.requestKey });
      const privateLink = buildOwnerLink(origin, { id, key });
      return { state: "waiting", request: { link, privateLink, expiresAt: found.expiresAt, spares: sparesOf(found) } };
    } catch (error) {
      if (error instanceof CryptoError) return { state: "unreadable" };
      throw error;
    }
  }

  /** Dépose un double de la clé du lien privé, que `sealFor` chiffre pour ce qui l'ouvrira. */
  async function spare(sealFor: (request: Bytes, owner: Bytes) => Promise<SpareKey>): Promise<Spared> {
    const { id, key, token } = await ours();
    if (requestKey === null) throw new RangeError("Demande pas encore retrouvée");
    const reply = await keeper.keepSpareKey(id, { token, ...(await sealFor(requestKey, key)) });
    return reply.state === "gone" ? { state: "gone", reason: reply.reason ?? "unknown" } : { state: "kept" };
  }

  return {
    takesPasskeys: passkeys.available,

    async create() {
      const created = await newRequest();
      const { id, expiresAt } = await keeper.create(created.sealed);
      owned = { id, key: created.ownerKey };
      requestKey = created.requestKey;
      const link = buildRequestLink(origin, { id, key: requestKey });
      return { link, privateLink: buildOwnerLink(origin, owned), expiresAt, spares: sparesOf({}) };
    },

    check,

    async cancel() {
      const { id, token } = await ours();
      const reply = await keeper.cancel(id, token);
      return reply.state === "gone" ? { state: "gone", reason: reply.reason ?? "unknown" } : check();
    },

    addPasskey: () =>
      spare(async (request, owner) => ({ kind: "passkey", spareKey: await sealForPasskey(request, await passkeys.own(), owner) })),

    async addPassphrase(passphrase) {
      if (passphraseLength(passphrase) < projectConfig.crypto.passphraseAdvisedLength) return { state: "too-short" };
      return spare(async (request, owner) => {
        const lock = await passphraseLock(request, passphrase);
        return { kind: "passphrase", spareKey: await sealForPassphrase(lock, owner), tokenHash: lock.tokenHash };
      });
    },
  };
}
