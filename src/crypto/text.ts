/**
 * Chiffrement d'un texte : AES-256-GCM, IV aléatoire, texte cadré par sa
 * longueur puis complété de zéros jusqu'au palier suivant (1, 2, 4… Kio), pour
 * que la taille chiffrée ne trahisse pas la longueur exacte.
 *
 *   donnée chiffrée = IV (12 octets) ‖ AES-GCM(clé texte, IV, AAD, longueur u32 ‖ texte ‖ zéros) ‖ étiquette
 *   AAD             = "secret-share/v1/text/" + id
 */
import { projectConfig } from "../project/config/index";
import { GCM_IV_BYTES, isValidTextCiphertextSize, textBucketBytes } from "../shared/layout";
import { type Bytes, concatBytes, fromUtf8, randomBytes, utf8 } from "./bytes";
import { CryptoError } from "./errors";
import { FORMAT_LABEL, type SecretKeys } from "./keys";

function textAad(id: string): Bytes {
  return utf8(`${FORMAT_LABEL}/text/${id}`);
}

/** Longueur du texte une fois encodé, pour vérifier la limite avant de chiffrer. */
export function textByteLength(text: string): number {
  return utf8(text).length;
}

export async function encryptText(keys: SecretKeys, text: string): Promise<Bytes> {
  const plain = utf8(text);
  if (plain.length > projectConfig.limits.textMaxBytes) {
    throw new CryptoError("too-large", "Texte trop long");
  }
  const framed = new Uint8Array(textBucketBytes(plain.length));
  new DataView(framed.buffer).setUint32(0, plain.length);
  framed.set(plain, 4);
  const iv = randomBytes(GCM_IV_BYTES);
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: textAad(keys.id) },
    keys.textKey,
    framed,
  );
  return concatBytes(iv, new Uint8Array(sealed));
}

export async function decryptText(keys: SecretKeys, data: Uint8Array): Promise<string> {
  if (!isValidTextCiphertextSize(data.length)) {
    throw new CryptoError("corrupt", "Taille de texte chiffré invalide");
  }
  let framed: Bytes;
  try {
    framed = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: data.slice(0, GCM_IV_BYTES), additionalData: textAad(keys.id) },
        keys.textKey,
        data.slice(GCM_IV_BYTES),
      ),
    );
  } catch {
    throw new CryptoError("corrupt", "Le texte ne se déchiffre pas");
  }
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
