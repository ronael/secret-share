/**
 * Les défis que signe la passkey. Chacun porte sa date et la marque du portier (un HMAC) : on
 * reconnaît les siens sans en avoir noté aucun, donc une visite n'écrit rien.
 */
import { fromBase64Url, toBase64Url } from "../../shared/base64url";

type Bytes = Uint8Array<ArrayBuffer>;

/** Le temps de regarder son téléphone, ou de scanner le code qu'affiche un autre ordinateur. */
const CHALLENGE_MS = 5 * 60 * 1000;
/** Une date (8 octets), du hasard (16), puis la marque (32). */
const DATE_BYTES = 8;
const SIGNED_BYTES = 24;
const CHALLENGE_BYTES = 56;

const HMAC = { name: "HMAC", hash: "SHA-256" };

export function newChallengeKey(): Bytes {
  return crypto.getRandomValues(new Uint8Array(32));
}

function importKey(key: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", key, HMAC, false, ["sign", "verify"]);
}

export async function newChallenge(key: Bytes, now: number): Promise<string> {
  const bytes = new Uint8Array(CHALLENGE_BYTES);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(now));
  crypto.getRandomValues(bytes.subarray(DATE_BYTES, SIGNED_BYTES));
  bytes.set(new Uint8Array(await crypto.subtle.sign(HMAC, await importKey(key), bytes.subarray(0, SIGNED_BYTES))), SIGNED_BYTES);
  return toBase64Url(bytes);
}

/** Quand ce défi a été posé ; null s'il n'est pas de nous, ou s'il a trop attendu. */
export async function challengeDate(key: Bytes, challenge: string, now: number): Promise<number | null> {
  let bytes: Bytes;
  try {
    bytes = fromBase64Url(challenge);
  } catch {
    return null;
  }
  const genuine = await crypto.subtle.verify(HMAC, await importKey(key), bytes.subarray(SIGNED_BYTES), bytes.subarray(0, SIGNED_BYTES));
  if (!genuine) return null;
  const date = Number(new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(0));
  return now - date <= CHALLENGE_MS ? date : null;
}
