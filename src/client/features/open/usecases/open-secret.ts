/**
 * Ouvrir un secret : dériver les clés du lien (et de la phrase de passe),
 * prouver au serveur qu'on détient le lien, déchiffrer sur l'appareil, puis dire
 * au serveur que tout est arrivé, pour qu'il efface.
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
import { approximatePlainBytes } from "../../../../shared/layout";
import { type GoneReason, newReaderToken } from "../../../../shared/protocol";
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
  const status = await fetcher.status(link.id);
  if (status.state === "gone") return { state: "gone", reason: status.reason ?? null };
  const info: SecretInfo =
    status.kind === "file"
      ? { kind: "file", expiresAt: status.expiresAt, approxBytes: approximatePlainBytes(status.size ?? 0) }
      : { kind: "text", expiresAt: status.expiresAt };
  return { state: "sealed", info };
}

export type DownloadProgress = (receivedBytes: number, header: FileHeader | null) => void;

/** `erased` : le serveur a confirmé avoir effacé le contenu. Sinon, il le fera à l'échéance. */
export type UnsealedSecret =
  | { kind: "text"; text: string; erased: boolean }
  | {
      kind: "file";
      /** Taille chiffrée, en octets. */
      size: number;
      /** Télécharge et déchiffre ; peut être relancé tant que court `limits.receiveWindowSeconds`. */
      download(onProgress: DownloadProgress): Promise<DecryptedFile>;
      /**
       * Dit au serveur que le fichier est enregistré, pour qu'il l'efface ; vrai s'il l'a
       * confirmé à temps. Sans cela, il l'efface au bout de `limits.receiveWindowSeconds`.
       */
      received(): Promise<boolean>;
    };

export type UnsealFn = (passphrase: string | null) => Promise<UnsealedSecret>;

/** Au-delà, le secret s'affiche sans attendre que le serveur confirme l'avoir effacé. */
export const CONFIRM_PATIENCE_MS = 2000;

export interface UnsealerOptions {
  /** Combien attendre que le serveur confirme l'effacement. */
  patienceMs?: number;
  /** Le jeton de lecture de cette page, quand elle le reprend d'avant un rechargement. */
  readerToken?: string;
  /** Tout est arrivé : appelé juste avant de le dire au serveur. */
  onReceived?: () => void;
}

/**
 * Prépare l'ouverture d'un lien par cette page. Son jeton de lecture lui est propre :
 * si la connexion lâche en route, un nouvel essai redonne le contenu, à elle seule.
 * Une autre page munie du même lien trouve le secret déjà ouvert.
 */
export function createUnsealer(fetcher: SecretFetcher, link: SecretLink, options: UnsealerOptions = {}): UnsealFn {
  const { patienceMs = CONFIRM_PATIENCE_MS, readerToken = newReaderToken(), onReceived } = options;

  async function confirmReceived(): Promise<boolean> {
    onReceived?.();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise<boolean>((resolve) => {
      timer = setTimeout(resolve, patienceMs, false);
    });
    const answer = fetcher.received(link.id, readerToken).catch(() => false);
    return Promise.race([answer, patience]).finally(() => clearTimeout(timer));
  }

  return async (passphrase) => {
    if (link.hasPassphrase && (passphrase === null || passphrase === "")) {
      throw new RangeError("Ce secret demande une phrase de passe");
    }
    const keys = await deriveSecretKeys(link.master, link.hasPassphrase && passphrase !== null ? passphrase : undefined);
    const opened = await fetcher.open(link.id, keys.token, readerToken);
    if (opened.kind === "text") {
      const text = await decryptText(keys, fromBase64Url(opened.ciphertext));
      return { kind: "text", text, erased: await confirmReceived() };
    }
    return {
      kind: "file",
      size: opened.size,
      async download(onProgress) {
        const decryptor = new FileDecryptor(keys);
        let received = 0;
        await fetcher.download(link.id, readerToken, opened.size, async (chunk) => {
          await decryptor.push(chunk);
          received += chunk.byteLength;
          onProgress(received, decryptor.pendingHeader);
        });
        return decryptor.finish();
      },
      // Pas avant l'enregistrement : un fichier déchiffré mais perdu en route se télécharge encore.
      received: confirmReceived,
    };
  };
}
