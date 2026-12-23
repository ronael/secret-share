/**
 * HPKE (RFC 9180), en un seul message et en mode PSK, sur WebCrypto seul : chiffrer pour
 * une clé publique, en y mêlant un secret (`psk`) que les deux côtés ont déjà.
 *
 *   KEM   DHKEM(P-256, HKDF-SHA256)      KDF   HKDF-SHA256      AEAD   AES-256-GCM
 *
 * Il faut les deux pour lire : la clé privée, et le secret partagé. Qui ne connaît que ce
 * secret ne lit rien ; et qui saurait un jour casser P-256, avec un ordinateur quantique par
 * exemple, ne lirait rien non plus sans lui. Seul qui le connaît peut écrire.
 *
 * P-256, et non X25519 : tous les navigateurs savent s'en servir depuis des années.
 */
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import { PUBLIC_KEY_BYTES } from "../shared/layout";
import { type Bytes, concatBytes, utf8 } from "./bytes";
import { CryptoError } from "./errors";

const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;

/** Identifiants de la RFC 9180, § 5 et 7. */
const KEM_ID = 0x0010;
const KDF_ID = 0x0001;
const AEAD_ID = 0x0002;
const MODE_PSK = 0x01;
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const HASH_BYTES = 32;

/** Ce que les deux côtés doivent dire pareil, faute de quoi rien ne se déchiffre. */
export interface HpkeContext {
  readonly info: Bytes;
  /** 32 octets au moins, tirés au hasard. */
  readonly psk: Bytes;
  readonly pskId: Bytes;
  readonly aad?: Bytes;
}

const NONE = new Uint8Array(0);

function twoBytes(value: number): Bytes {
  return new Uint8Array([value >> 8, value & 0xff]);
}

async function hmac(key: Bytes, data: Bytes): Promise<Bytes> {
  // WebCrypto refuse une clé vide ; HMAC la complète de zéros, comme ici.
  const raw = key.length === 0 ? new Uint8Array(HASH_BYTES) : key;
  const imported = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, data));
}

/** LabeledExtract et LabeledExpand (§ 4), pour une suite donnée. */
function labeledKdf(suiteId: Bytes) {
  const tag = (label: string) => concatBytes(utf8("HPKE-v1"), suiteId, utf8(label));
  return {
    extract: (salt: Bytes, label: string, ikm: Bytes) => hmac(salt, concatBytes(tag(label), ikm)),
    /** Un seul tour de HMAC suffit : rien ici ne dépasse 32 octets. */
    async expand(prk: Bytes, label: string, info: Bytes, length: number): Promise<Bytes> {
      const block = await hmac(prk, concatBytes(twoBytes(length), tag(label), info, new Uint8Array([1])));
      return block.slice(0, length);
    },
  };
}

/** Le secret partagé du KEM (§ 4.1), lié aux deux clés publiques. */
async function sharedSecret(own: CryptoKey, other: CryptoKey, ephemeral: Bytes, recipient: Bytes): Promise<Bytes> {
  const kdf = labeledKdf(concatBytes(utf8("KEM"), twoBytes(KEM_ID)));
  const agreement = { name: CURVE.name, public: other };
  const dh = new Uint8Array(await crypto.subtle.deriveBits(agreement, own, 256));
  const prk = await kdf.extract(NONE, "eae_prk", dh);
  return kdf.expand(prk, "shared_secret", concatBytes(ephemeral, recipient), HASH_BYTES);
}

/** La clé et le nonce du message (§ 5.1). Chaque message a les siens : le nonce ne sert qu'une fois. */
async function messageKey(shared: Bytes, { info, psk, pskId, aad }: HpkeContext) {
  const kdf = labeledKdf(concatBytes(utf8("HPKE"), twoBytes(KEM_ID), twoBytes(KDF_ID), twoBytes(AEAD_ID)));
  const context = concatBytes(
    new Uint8Array([MODE_PSK]),
    await kdf.extract(NONE, "psk_id_hash", pskId),
    await kdf.extract(NONE, "info_hash", info),
  );
  const secret = await kdf.extract(shared, "secret", psk);
  const raw = await kdf.expand(secret, "key", context, KEY_BYTES);
  const iv = await kdf.expand(secret, "base_nonce", context, NONCE_BYTES);
  return {
    key: await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]),
    parameters: { name: "AES-GCM", iv, additionalData: aad ?? NONE },
  };
}

function importPublic(raw: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, CURVE, true, []);
}

/** Ces octets sont-ils un point de la courbe ? À toute autre « clé », on ne pourrait rien chiffrer. */
export function isPublicKey(raw: Bytes): Promise<boolean> {
  return importPublic(raw).then(
    () => true,
    () => false,
  );
}

async function exportPublic(key: CryptoKey): Promise<Bytes> {
  return new Uint8Array((await crypto.subtle.exportKey("raw", key)) as ArrayBuffer);
}

async function generatePair(extractable: boolean): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey(CURVE, extractable, ["deriveBits"])) as CryptoKeyPair;
}

/** Une paire de clés, telle qu'elle s'enregistre : la partie privée (32 octets) et la clé publique. */
export interface RawKeyPair {
  readonly privateKey: Bytes;
  readonly publicKey: Bytes;
}
export const PRIVATE_KEY_BYTES = 32;

export async function newKeyPair(): Promise<RawKeyPair> {
  const pair = await generatePair(true);
  const { d } = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return { privateKey: fromBase64Url(d ?? ""), publicKey: await exportPublic(pair.publicKey) };
}

/** Une fois importée, la clé privée ne se relit plus. */
export function importPrivateKey({ privateKey, publicKey }: RawKeyPair): Promise<CryptoKey> {
  const coordinate = (start: number) => toBase64Url(publicKey.slice(start, start + 32));
  const jwk = { kty: "EC", crv: CURVE.namedCurve, x: coordinate(1), y: coordinate(33), d: toBase64Url(privateKey) };
  return crypto.subtle.importKey("jwk", jwk, CURVE, false, ["deriveBits"]);
}

/** Chiffre `message` pour `recipient` : clé éphémère ‖ message chiffré ‖ étiquette. */
export async function hpkeSeal(recipient: Bytes, context: HpkeContext, message: Bytes): Promise<Bytes> {
  const pair = await generatePair(false);
  const ephemeral = await exportPublic(pair.publicKey);
  const shared = await sharedSecret(pair.privateKey, await importPublic(recipient), ephemeral, recipient);
  const { key, parameters } = await messageKey(shared, context);
  return concatBytes(ephemeral, new Uint8Array(await crypto.subtle.encrypt(parameters, key, message)));
}

/** Déchiffre ce que rend `hpkeSeal`. */
export async function hpkeOpen(privateKey: CryptoKey, recipient: Bytes, context: HpkeContext, sealed: Bytes): Promise<Bytes> {
  try {
    const ephemeral = sealed.slice(0, PUBLIC_KEY_BYTES);
    const shared = await sharedSecret(privateKey, await importPublic(ephemeral), ephemeral, recipient);
    const { key, parameters } = await messageKey(shared, context);
    return new Uint8Array(await crypto.subtle.decrypt(parameters, key, sealed.slice(PUBLIC_KEY_BYTES)));
  } catch {
    throw new CryptoError("corrupt", "Message illisible avec cette clé");
  }
}
