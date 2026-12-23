/** Un message chiffré d'un bloc : IV aléatoire (12 octets) ‖ AES-256-GCM ‖ étiquette. */
import { GCM_IV_BYTES } from "../shared/layout";
import { type Bytes, concatBytes, randomBytes } from "./bytes";
import { CryptoError } from "./errors";

/** `label` n'est pas dans le résultat, mais il faut le redonner pour déchiffrer : un message ne passe pas pour un autre. */
export async function sealBytes(key: CryptoKey, label: Bytes, plain: Bytes): Promise<Bytes> {
  const iv = randomBytes(GCM_IV_BYTES);
  return concatBytes(iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: label }, key, plain)));
}

export async function openBytes(key: CryptoKey, label: Bytes, sealed: Uint8Array): Promise<Bytes> {
  const parameters = { name: "AES-GCM", iv: sealed.slice(0, GCM_IV_BYTES), additionalData: label };
  try {
    return new Uint8Array(await crypto.subtle.decrypt(parameters, key, sealed.slice(GCM_IV_BYTES)));
  } catch {
    throw new CryptoError("corrupt", "Message altéré, ou mauvaise clé");
  }
}
