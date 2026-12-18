/**
 * Ouvrir un secret : dériver les clés du lien (et de la phrase de passe),
 * prouver au serveur qu'on détient le lien, déchiffrer sur l'appareil.
 */
import {
  decryptText,
  type DecryptedFile,
  deriveSecretId,
  deriveSecretKeys,
  FileDecryptor,
  type FileHeader,
  type SecretLink,
} from "../../../../crypto";
import { fromBase64Url } from "../../../../shared/base64url";
import { approximatePlainBytes } from "../../../../shared/layout";
import type { GoneReason } from "../../../../shared/protocol";
import type { SecretFetcher } from "../ports";

/** Ce qu'on sait d'un secret avant de l'ouvrir : sa nature, son échéance, la taille approchée d'un fichier. */
export type SecretInfo =
  | { kind: "text"; expiresAt: number }
  | {
      kind: "file";
      expiresAt: number;
      /** À 64 Kio près : la vraie taille est chiffrée avec le nom. */
      approxBytes: number;
    };

export type PeekResult = { state: "sealed"; info: SecretInfo } | { state: "gone"; reason: GoneReason | null };

/** Regarder sans ouvrir : seul l'identifiant part au serveur, ni jeton ni clé. */
export async function peekSecret(fetcher: SecretFetcher, link: SecretLink): Promise<PeekResult> {
  const status = await fetcher.status(await deriveSecretId(link.master));
  if (status.state === "gone") return { state: "gone", reason: status.reason ?? null };
  const info: SecretInfo =
    status.kind === "file"
      ? { kind: "file", expiresAt: status.expiresAt, approxBytes: approximatePlainBytes(status.size ?? 0) }
      : { kind: "text", expiresAt: status.expiresAt };
  return { state: "sealed", info };
}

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
