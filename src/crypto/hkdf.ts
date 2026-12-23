/** HKDF-SHA-256 sans sel : une valeur ou une clé différente par étiquette, tirées du même secret. */
import { type Bytes, utf8 } from "./bytes";

const EMPTY_SALT = new Uint8Array(0);

async function importHkdf(ikm: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits", "deriveKey"]);
}

function parameters(info: string) {
  return { name: "HKDF", hash: "SHA-256", salt: EMPTY_SALT, info: utf8(info) };
}

export async function hkdfBytes(ikm: Bytes, info: string, length: number): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.deriveBits(parameters(info), await importHkdf(ikm), length * 8));
}

/** Une clé AES-256-GCM, que rien ne peut relire une fois tirée. */
export async function hkdfAesKey(ikm: Bytes, info: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(parameters(info), await importHkdf(ikm), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
