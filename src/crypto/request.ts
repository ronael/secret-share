/**
 * Demander un secret : quelqu'un crée une demande, en envoie le lien, et reçoit par là le secret
 * d'une autre personne. Celle-ci dépose un secret ordinaire, puis laisse dans la demande le lien
 * de ce secret, chiffré pour qui l'a demandée.
 *
 *   (d, P) = paire de clés P-256, tirée pour cette demande
 *   K      = SHA-256("secret-share/request/v1/link-key" ‖ P)      dans le lien de demande
 *   S      = 32 octets au hasard                                  dans le lien privé
 *
 * Le serveur garde, sans pouvoir rien en lire :
 *
 *   invitation = IV ‖ AES-GCM(HKDF(K), P)          de quoi répondre
 *   trousseau  = IV ‖ AES-GCM(HKDF(S), d ‖ P)      de quoi lire la réponse
 *   réponse    = HPKE(P, psk = K)(fragment du lien du secret déposé)
 *   et les empreintes de deux jetons, tirés de K pour répondre, et de S pour lire ou annuler.
 *
 * K sert deux fois : c'est la clé de l'invitation, et l'empreinte de la clé publique P. Qui
 * répond vérifie donc qu'il chiffre bien pour la personne dont il a reçu le lien, même si le
 * serveur, ou quelqu'un d'autre qui aurait ce lien, lui présente une autre clé.
 *
 * Le lien de demande peut ainsi passer entre toutes les mains : il permet de répondre, pas de lire
 * la réponse, même à qui aurait aussi une copie du serveur. Il y faut S, ou de quoi ouvrir le double
 * que la personne qui demande en a laissé : sa passkey ou sa phrase de passe (spare-key.ts).
 */
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import { ANSWER_BYTES, INVITATION_BYTES, KEYRING_BYTES } from "../shared/layout";
import type { NewRequestRequest } from "../shared/protocol";
import { type Bytes, concatBytes, fromUtf8, randomBytes, utf8 } from "./bytes";
import { buildCodedLink, isCodedFragment, parseCodedFragment } from "./coded-link";
import { CryptoError } from "./errors";
import { hkdfAesKey, hkdfBytes } from "./hkdf";
import { hpkeOpen, hpkeSeal, type HpkeContext, importPrivateKey, isPublicKey, newKeyPair, PRIVATE_KEY_BYTES } from "./hpke";
import { linkFragment, parseLinkFragment, type SecretLink } from "./link";
import { openBytes, sealBytes } from "./sealed-bytes";
import { type Token, tokenOf } from "./token";

export const label = (name: string) => `secret-share/request/v1/${name}`;
const OWNER_KEY_BYTES = 32;

/** Le lien de demande, à envoyer : où est la demande, et K, qui permet d'y répondre. */
export interface RequestLink {
  readonly id: string;
  readonly requestKey: Bytes;
}

/** Le lien privé, à garder : où est la demande, et S, qui ouvre la réponse. */
export interface OwnerLink {
  readonly id: string;
  readonly ownerKey: Bytes;
}

export interface NewRequest {
  /** Ce que le serveur reçoit, en base64url. */
  readonly sealed: NewRequestRequest;
  /** K : à envoyer, dans le lien de demande. */
  readonly requestKey: Bytes;
  /** S : à garder, dans le lien privé. */
  readonly ownerKey: Bytes;
}

async function requestKeyFor(publicKey: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", concatBytes(utf8(label("link-key")), publicKey)));
}

/** Le jeton qui permet de répondre, tiré du lien de demande. */
export async function answerToken(requestKey: Bytes): Promise<Token> {
  return tokenOf(await hkdfBytes(requestKey, label("answer-token"), 32));
}

/** Le jeton qui permet de lire la réponse ou d'annuler, tiré du lien privé. */
export async function ownerToken(ownerKey: Bytes): Promise<Token> {
  return tokenOf(await hkdfBytes(ownerKey, label("owner-token"), 32));
}

export async function newRequest(): Promise<NewRequest> {
  const { privateKey, publicKey } = await newKeyPair();
  const requestKey = await requestKeyFor(publicKey);
  const ownerKey = randomBytes(OWNER_KEY_BYTES);
  const invitation = await sealBytes(await hkdfAesKey(requestKey, label("invitation-key")), utf8(label("invitation")), publicKey);
  const keyring = await sealBytes(await hkdfAesKey(ownerKey, label("keyring-key")), utf8(label("keyring")), concatBytes(privateKey, publicKey));
  return {
    sealed: {
      ownerHash: (await ownerToken(ownerKey)).tokenHash,
      answerHash: (await answerToken(requestKey)).tokenHash,
      invitation: toBase64Url(invitation),
      keyring: toBase64Url(keyring),
    },
    requestKey,
    ownerKey,
  };
}

export function sized(encoded: string, bytes: number): Bytes {
  let decoded: Bytes;
  try {
    decoded = fromBase64Url(encoded);
  } catch {
    throw new CryptoError("corrupt", "Données mal écrites");
  }
  if (decoded.length !== bytes) throw new CryptoError("corrupt", "Taille inattendue");
  return decoded;
}

function context(id: string, requestKey: Bytes): HpkeContext {
  return { info: utf8(label("answer")), psk: requestKey, pskId: utf8(id) };
}

/**
 * La clé publique de qui demande, tirée de l'invitation. Échoue si elle n'est pas celle dont le
 * lien porte l'empreinte : la réponse serait chiffrée pour quelqu'un d'autre. Échoue aussi si ce
 * n'est pas une clé : mieux vaut le savoir avant d'écrire un secret que personne ne pourrait lire.
 */
export async function acceptInvitation(requestKey: Bytes, invitation: string): Promise<Bytes> {
  const key = await hkdfAesKey(requestKey, label("invitation-key"));
  const publicKey = await openBytes(key, utf8(label("invitation")), sized(invitation, INVITATION_BYTES));
  if (toBase64Url(await requestKeyFor(publicKey)) !== toBase64Url(requestKey)) {
    throw new CryptoError("corrupt", "Cette clé n'est pas celle de la demande");
  }
  if (!(await isPublicKey(publicKey))) throw new CryptoError("corrupt", "Cette clé n'en est pas une");
  return publicKey;
}

/** Chiffre le lien du secret déposé pour la personne qui l'a demandé. `answer` : toujours la même taille. */
export async function sealAnswer(request: RequestLink, publicKey: Bytes, secret: SecretLink): Promise<string> {
  if (secret.hasPassphrase) throw new RangeError("Une réponse n'a pas de phrase de passe");
  return toBase64Url(await hpkeSeal(publicKey, context(request.id, request.requestKey), utf8(linkFragment(secret))));
}

/** Le trousseau ouvert : de quoi refaire le lien de demande, et lire la réponse. */
export interface Keyring {
  readonly requestKey: Bytes;
  readonly publicKey: Bytes;
  readonly privateKey: CryptoKey;
}

export async function openKeyring(ownerKey: Bytes, keyring: string): Promise<Keyring> {
  const key = await hkdfAesKey(ownerKey, label("keyring-key"));
  const pair = await openBytes(key, utf8(label("keyring")), sized(keyring, KEYRING_BYTES));
  const publicKey = pair.slice(PRIVATE_KEY_BYTES);
  return {
    requestKey: await requestKeyFor(publicKey),
    publicKey,
    privateKey: await importPrivateKey({ privateKey: pair.slice(0, PRIVATE_KEY_BYTES), publicKey }),
  };
}

/**
 * Le lien du secret déposé. Il est relu et vérifié : qui répond écrit ce qu'il veut dans sa
 * réponse, et la page n'ira nulle part ailleurs que vers un secret à ouvrir.
 */
export async function openAnswer(id: string, keyring: Keyring, answer: string): Promise<SecretLink> {
  const plain = await hpkeOpen(keyring.privateKey, keyring.publicKey, context(id, keyring.requestKey), sized(answer, ANSWER_BYTES));
  let link: SecretLink | null = null;
  try {
    link = parseLinkFragment(fromUtf8(plain));
  } catch {
    // Pas même un texte.
  }
  if (link === null) throw new CryptoError("corrupt", "La réponse ne contient pas le lien d'un secret");
  return link;
}

// --- Liens -------------------------------------------------------------------

/** Le lien de demande, à envoyer : https://<domaine>/#d1.<identifiant>.<K>.<contrôle> */
export function buildRequestLink(origin: string, { id, requestKey }: RequestLink): string {
  return buildCodedLink("d", origin, { id, token: toBase64Url(requestKey) });
}

/** Le lien privé, à garder : https://<domaine>/#r1.<identifiant>.<S>.<contrôle> */
export function buildOwnerLink(origin: string, { id, ownerKey }: OwnerLink): string {
  return buildCodedLink("r", origin, { id, token: toBase64Url(ownerKey) });
}

export const isRequestFragment = (fragment: string) => isCodedFragment("d", fragment);
export const isOwnerFragment = (fragment: string) => isCodedFragment("r", fragment);

export function parseRequestFragment(fragment: string): RequestLink | null {
  const link = parseCodedFragment("d", fragment);
  return link === null ? null : { id: link.id, requestKey: fromBase64Url(link.token) };
}

export function parseOwnerFragment(fragment: string): OwnerLink | null {
  const link = parseCodedFragment("r", fragment);
  return link === null ? null : { id: link.id, ownerKey: fromBase64Url(link.token) };
}
