/**
 * Vérifie ce que rend une passkey : la norme WebAuthn (niveau 3, § 7.1 et 7.2), réduite à une seule
 * personne et une seule adresse. Le calcul reste celui de WebCrypto ; ce fichier relit ce qui a été
 * signé, et un test le passe aux exemples officiels de la norme (test/worker/passkey.test.ts).
 *
 * Trois choses ne sont pas vérifiées, exprès. Que la personne ait montré son visage, son empreinte ou
 * son code : on le demande, mais un gestionnaire de mots de passe déjà déverrouillé peut s'en passer,
 * et l'exiger lui ferait réclamer son mot de passe maître. L'attestation, qui dirait la marque de
 * l'appareil : seul un lien de création permet d'enregistrer une passkey, et c'est lui qui fait foi.
 * Et le compteur de signatures, qui trahit la copie d'une clé physique : une passkey synchronisée le
 * laisse à zéro.
 */
import { toBase64Url } from "../../shared/base64url";
import { sameBytes, sha256 } from "../../worker/digest";
import type { PasskeyAlgorithm } from "../protocol";
import { bytesAt, type CborValue, readCbor } from "./cbor";

type Bytes = Uint8Array<ArrayBuffer>;

/** La page pour laquelle on signe : son domaine, auquel la passkey est liée, et son origine exacte. */
export interface Place {
  readonly rpId: string;
  readonly origin: string;
}

/** Ce qu'on garde d'une passkey : sa moitié publique. L'autre reste dans l'appareil ou le gestionnaire de mots de passe. */
export interface Passkey {
  readonly id: string;
  readonly algorithm: PasskeyAlgorithm;
  readonly publicKey: JsonWebKey;
}

/** Ce que l'appareil (`authenticatorData`) et le navigateur (`clientData`, du JSON) disent de l'échange. */
interface Exchange {
  readonly authenticatorData: Bytes;
  readonly clientData: Bytes;
}

export interface SignedChallenge extends Exchange {
  /** Quelle passkey a signé. */
  readonly id: string;
  readonly signature: Bytes;
}

export interface NewPasskey {
  /** Une table CBOR, dont `authData` est ce que dit l'appareil. */
  readonly attestation: Bytes;
  readonly clientData: Bytes;
}

/** `authenticatorData` : l'empreinte du domaine (32 octets), des drapeaux (1), un compteur (4), puis la passkey créée. */
const FLAGS_AT = 32;
const HEADER_BYTES = 37;
/** Après l'en-tête, le modèle de l'appareil (16 octets), puis la longueur de l'identifiant (2), puis lui. */
const ID_LENGTH_AT = HEADER_BYTES + 16;
/** Au-delà, la norme demande de refuser l'identifiant. */
const ID_MAX_BYTES = 1023;

/** Quelqu'un était là, et a dit oui. */
const PRESENT = 0b0000_0001;
/** La passkey peut se synchroniser ; elle l'est. */
const SYNCABLE = 0b0000_1000;
const SYNCED = 0b0001_0000;
/** Une passkey vient d'être créée, et la suite la décrit. */
const CREATED = 0b0100_0000;

const has = (flags: number, wanted: number) => (flags & wanted) === wanted;

function parsed(clientData: Bytes): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(clientData));
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Le défi auquel répond cet échange, s'il a bien eu lieu sur notre page, pour notre domaine, avec
 * quelqu'un. Null sinon. Reste à savoir si ce défi est l'un des nôtres.
 */
async function answeredChallenge(type: "webauthn.create" | "webauthn.get", { clientData, authenticatorData }: Exchange, place: Place): Promise<string | null> {
  const client = parsed(clientData);
  if (client?.type !== type || client.origin !== place.origin || typeof client.challenge !== "string") return null;
  // Notre page n'accepte aucun cadre : un échange venu d'un cadre n'est pas d'elle.
  if ((client.crossOrigin ?? false) !== false || client.topOrigin !== undefined) return null;
  const flags = authenticatorData[FLAGS_AT] ?? 0;
  if (authenticatorData.byteLength < HEADER_BYTES || !has(flags, PRESENT)) return null;
  if (has(flags, SYNCED) && !has(flags, SYNCABLE)) return null;
  return sameBytes(authenticatorData.slice(0, FLAGS_AT), await sha256(place.rpId)) ? client.challenge : null;
}

/** Ce que WebCrypto demande pour chaque signature acceptée. */
const VERIFIERS = {
  [-7]: { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" },
  [-257]: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
} satisfies Record<PasskeyAlgorithm, object>;

function importKey({ algorithm, publicKey }: Passkey): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", publicKey, VERIFIERS[algorithm], false, ["verify"]);
}

/** Taille de chacun des deux nombres d'une signature ES256. */
const NUMBER_BYTES = 32;

/**
 * Une signature ES256, telle que la rend une passkey (deux nombres en DER), écrite comme la demande
 * WebCrypto : bout à bout, sur 32 octets chacun. Null si elle n'en a pas la forme. Les zéros devant
 * un nombre ne comptent pas, même inutiles : une signature sur quelques centaines en garde, chez
 * des gestionnaires de mots de passe répandus.
 */
export function rawEcdsaSignature(der: Bytes): Bytes | null {
  const raw = new Uint8Array(2 * NUMBER_BYTES);
  if (der[0] !== 0x30 || der[1] !== der.byteLength - 2) return null;
  let at = 2;
  for (const end of [NUMBER_BYTES, 2 * NUMBER_BYTES]) {
    const length = der[at + 1] ?? 0;
    const digits = der.subarray(at + 2, at + 2 + length);
    const number = digits.subarray(digits.findIndex((digit) => digit !== 0));
    if (der[at] !== 0x02 || number.byteLength > NUMBER_BYTES) return null;
    raw.set(number, end - number.byteLength);
    at += 2 + length;
  }
  return at === der.byteLength ? raw : null;
}

/** Est-ce bien cette passkey qui a signé cet échange ? */
export async function isSignedBy(passkey: Passkey, { signature, authenticatorData, clientData }: SignedChallenge): Promise<boolean> {
  const written = passkey.algorithm === -7 ? rawEcdsaSignature(signature) : signature;
  const content = new Uint8Array([...authenticatorData, ...(await sha256(clientData))]);
  return written !== null && crypto.subtle.verify(VERIFIERS[passkey.algorithm], await importKey(passkey), written, content);
}

/** Le défi que cette passkey a signé pour cette page ; null si l'échange ou la signature ne tiennent pas. */
export async function signedChallenge(signed: SignedChallenge, passkey: Passkey, place: Place): Promise<string | null> {
  const challenge = await answeredChallenge("webauthn.get", signed, place);
  return challenge !== null && (await isSignedBy(passkey, signed)) ? challenge : null;
}

/** Une clé publique, de l'écriture des passkeys (COSE, RFC 9052) à celle que lit WebCrypto (JWK). */
function publicKeyFrom(cose: CborValue): Pick<Passkey, "algorithm" | "publicKey"> {
  const algorithm: CborValue | undefined = cose instanceof Map ? cose.get(3) : undefined;
  const number = (name: number) => toBase64Url(bytesAt(cose, name));
  if (algorithm === -7) return { algorithm, publicKey: { kty: "EC", crv: "P-256", x: number(-2), y: number(-3) } };
  if (algorithm === -257) return { algorithm, publicKey: { kty: "RSA", n: number(-1), e: number(-2) } };
  throw new TypeError("signature inconnue");
}

/** La passkey que décrit l'appareil ; lève une erreur si on ne sait pas la lire, ou s'en servir. */
async function describedPasskey(authenticatorData: Bytes): Promise<Passkey> {
  const [high = 0, low = 0] = authenticatorData.subarray(ID_LENGTH_AT);
  const keyAt = ID_LENGTH_AT + 2 + 256 * high + low;
  const id = authenticatorData.subarray(ID_LENGTH_AT + 2, keyAt);
  if (id.byteLength === 0 || id.byteLength > ID_MAX_BYTES) throw new RangeError("identifiant hors norme");
  const passkey = { id: toBase64Url(id), ...publicKeyFrom(readCbor(authenticatorData.slice(keyAt))) };
  await importKey(passkey);
  return passkey;
}

/**
 * La passkey qui vient d'être créée, et le défi auquel elle répond ; null si l'échange ne tient pas.
 * Rien ne la signe : seul le code du lien de création, vérifié à part, permet de l'enregistrer.
 */
export async function createdPasskey({ attestation, clientData }: NewPasskey, place: Place): Promise<{ readonly passkey: Passkey; readonly challenge: string } | null> {
  try {
    const authenticatorData = bytesAt(readCbor(attestation), "authData");
    const challenge = await answeredChallenge("webauthn.create", { authenticatorData, clientData }, place);
    if (challenge === null || !has(authenticatorData[FLAGS_AT] ?? 0, CREATED)) return null;
    return { challenge, passkey: await describedPasskey(authenticatorData) };
  } catch {
    // Une passkey qu'on ne sait pas lire fermerait le tableau pour de bon : mieux vaut la refuser tout de suite.
    return null;
  }
}
