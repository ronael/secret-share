/**
 * Créer un secret : tirer une clé, chiffrer sur l'appareil, n'envoyer que du
 * chiffré, rendre le lien. La clé ne quitte jamais cette fonction autrement
 * que dans le lien.
 */
import {
  buildLink,
  clampFileName,
  cleanFileName,
  deriveSecretKeys,
  encryptText,
  FileEncryptor,
  newMasterSecret,
} from "../../../../crypto";
import { toBase64Url } from "../../../../shared/base64url";
import type { SecretUploader } from "../ports";

export type SecretContent = { kind: "text"; text: string } | { kind: "file"; file: File };

export interface CreateOptions {
  ttlSeconds: number;
  /** Null : pas de phrase de passe. */
  passphrase: string | null;
  /** Origine du site, pour composer le lien. */
  origin: string;
  onProgress?: ((fraction: number) => void) | undefined;
  signal?: AbortSignal | undefined;
}

export interface CreatedSecret {
  link: string;
  expiresAt: number;
  hasPassphrase: boolean;
}

export async function createSecret(
  uploader: SecretUploader,
  content: SecretContent,
  options: CreateOptions,
): Promise<CreatedSecret> {
  const { signal } = options;
  const master = newMasterSecret();
  const passphrase = options.passphrase === null || options.passphrase === "" ? undefined : options.passphrase;
  const keys = await deriveSecretKeys(master, passphrase);
  signal?.throwIfAborted();

  let expiresAt: number;
  if (content.kind === "text") {
    const ciphertext = await encryptText(keys, content.text);
    signal?.throwIfAborted();
    ({ expiresAt } = await uploader.createText(
      { id: keys.id, tokenHash: keys.tokenHash, ttlSeconds: options.ttlSeconds, ciphertext: toBase64Url(ciphertext) },
      signal,
    ));
  } else {
    const { file } = content;
    const encryptor = new FileEncryptor(keys, file, { name: clampFileName(cleanFileName(file.name)), type: file.type, size: file.size });
    await uploader.startFile(
      {
        id: keys.id,
        tokenHash: keys.tokenHash,
        ttlSeconds: options.ttlSeconds,
        size: encryptor.ciphertextBytes,
        partCount: encryptor.partCount,
      },
      signal,
    );
    for (let part = 1; part <= encryptor.partCount; part++) {
      signal?.throwIfAborted();
      // Chiffré une seule fois : un nouvel essai renvoie exactement ces octets.
      const bytes = await encryptor.encryptPart(part);
      await uploader.uploadPart(keys.id, part, bytes, signal);
      options.onProgress?.(part / encryptor.partCount);
    }
    ({ expiresAt } = await uploader.completeFile(keys.id, signal));
  }
  options.onProgress?.(1);
  return { link: buildLink(options.origin, master, passphrase !== undefined), expiresAt, hasPassphrase: passphrase !== undefined };
}
