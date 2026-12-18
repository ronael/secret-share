/**
 * Ouvrir un secret : dériver les clés du lien (et de la phrase de passe),
 * prouver au serveur qu'on détient le lien, déchiffrer sur l'appareil.
 */
import {
  decryptText,
  type DecryptedFile,
  deriveSecretKeys,
  FileDecryptor,
  type FileHeader,
  type SecretLink,
} from "../../../../crypto";
import { fromBase64Url } from "../../../../shared/base64url";
import type { SecretFetcher } from "../ports";

export type DownloadProgress = (receivedBytes: number, header: FileHeader | null) => void;

export type UnsealedSecret =
  | { kind: "text"; text: string }
  | {
      kind: "file";
      /** Taille chiffrée, en octets. */
      size: number;
      /** Télécharge et déchiffre ; peut être relancé tant que le délai de téléchargement court. */
      download(onProgress: DownloadProgress): Promise<DecryptedFile>;
    };

export async function unsealSecret(
  fetcher: SecretFetcher,
  link: SecretLink,
  passphrase: string | null,
): Promise<UnsealedSecret> {
  if (link.hasPassphrase && (passphrase === null || passphrase === "")) {
    throw new RangeError("Ce secret demande une phrase de passe");
  }
  const keys = await deriveSecretKeys(link.master, link.hasPassphrase && passphrase !== null ? passphrase : undefined);
  const opened = await fetcher.open(keys.id, keys.token);
  if (opened.kind === "text") {
    return { kind: "text", text: await decryptText(keys, fromBase64Url(opened.ciphertext)) };
  }
  return {
    kind: "file",
    size: opened.size,
    async download(onProgress) {
      const decryptor = new FileDecryptor(keys);
      let received = 0;
      await fetcher.download(keys.id, opened.downloadToken, async (chunk) => {
        await decryptor.push(chunk);
        received += chunk.byteLength;
        onProgress(received, decryptor.pendingHeader);
      });
      return decryptor.finish();
    },
  };
}
