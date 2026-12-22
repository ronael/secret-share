import { trimEndWhere } from "./trim-end";

/** Base64url sans remplissage (RFC 4648 § 5), seule forme acceptée : une valeur a une seule écriture. */

const ALPHABET = /^[A-Za-z0-9_-]*$/;

/**
 * Les fonctions natives, quand le moteur les a (Cloudflare, navigateurs récents) : dix fois
 * plus rapides que le détour par une chaîne binaire, qui reste pour les autres.
 */
interface NativeBase64 {
  fromBase64?: (text: string, options: { alphabet: "base64url"; lastChunkHandling: "strict" }) => Uint8Array<ArrayBuffer>;
}
const native = Uint8Array as unknown as NativeBase64;
type NativeBytes = Uint8Array & { toBase64?: (options: { alphabet: "base64url"; omitPadding: true }) => string };

export function toBase64Url(bytes: Uint8Array): string {
  const encode = (bytes as NativeBytes).toBase64;
  if (encode !== undefined) return encode.call(bytes, { alphabet: "base64url", omitPadding: true });
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return trimEndWhere(btoa(binary).replace(/\+/g, "-").replace(/\//g, "_"), (character) => character === "=");
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!ALPHABET.test(text) || text.length % 4 === 1) {
    throw new TypeError("base64url invalide");
  }
  if (native.fromBase64 !== undefined) {
    // « strict » refuse les bits de reste non nuls : c'est la même exigence d'écriture unique.
    try {
      return native.fromBase64(text + "==".slice(0, (4 - (text.length % 4)) % 4), { alphabet: "base64url", lastChunkHandling: "strict" });
    } catch {
      throw new TypeError("base64url non canonique");
    }
  }
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  if (toBase64Url(bytes) !== text) {
    throw new TypeError("base64url non canonique");
  }
  return bytes;
}
