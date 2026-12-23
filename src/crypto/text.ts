/**
 * Chiffrement d'un texte : AES-256-GCM, IV aléatoire, texte cadré par sa
 * longueur puis complété de zéros jusqu'à une taille unique (64 Kio) : la taille
 * chiffrée ne dit rien de la longueur du texte.
 *
 *   donnée chiffrée = IV (12 octets) ‖ AES-GCM(clé texte, IV, AAD, longueur u32 ‖ texte ‖ zéros) ‖ étiquette
 *   AAD             = "secret-share/v1/text"
 */
import { projectConfig } from "../project/config/index";
import { isValidTextCiphertextSize, TEXT_PADDED_BYTES } from "../shared/layout";
import { type Bytes, fromUtf8, utf8 } from "./bytes";
import { CryptoError } from "./errors";
import { FORMAT_LABEL, type SecretKeys } from "./keys";
import { openBytes, sealBytes } from "./sealed-bytes";

const TEXT_AAD = utf8(`${FORMAT_LABEL}/text`);

/** Longueur du texte une fois encodé, pour vérifier la limite avant de chiffrer. */
export function textByteLength(text: string): number {
  return utf8(text).length;
}

export async function encryptText(keys: SecretKeys, text: string): Promise<Bytes> {
  const plain = utf8(text);
  if (plain.length > projectConfig.limits.textMaxBytes) {
    throw new CryptoError("too-large", "Texte trop long");
  }
  const framed = new Uint8Array(TEXT_PADDED_BYTES);
  new DataView(framed.buffer).setUint32(0, plain.length);
  framed.set(plain, 4);
  return sealBytes(keys.textKey, TEXT_AAD, framed);
}

export async function decryptText(keys: SecretKeys, data: Uint8Array): Promise<string> {
  if (!isValidTextCiphertextSize(data.length)) {
    throw new CryptoError("corrupt", "Taille de texte chiffré invalide");
  }
  const framed = await openBytes(keys.textKey, TEXT_AAD, data);
  const length = new DataView(framed.buffer).getUint32(0);
  if (length > framed.length - 4) {
    throw new CryptoError("corrupt", "Longueur de texte incohérente");
  }
  try {
    return fromUtf8(framed.subarray(4, 4 + length));
  } catch {
    throw new CryptoError("corrupt", "Texte mal encodé");
  }
}
