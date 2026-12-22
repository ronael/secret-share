/**
 * Créer un secret : tirer une clé, chiffrer sur l'appareil, n'envoyer que du
 * chiffré, rendre le lien, à l'adresse que donne le serveur. La clé ne quitte
 * jamais cette fonction autrement que dans le lien. Un second lien, sans la clé,
 * permet à la personne qui crée le secret de le suivre.
 */
import {
  buildFollowLink,
  buildLink,
  clampFileName,
  cleanFileName,
  deriveSecretKeys,
  encryptText,
  FileEncryptor,
  newFollowToken,
  newMasterSecret,
  normalizePassphrase,
} from "../../../../crypto";
import { toBase64Url } from "../../../../shared/base64url";
import type { CreatedResponse } from "../../../../shared/protocol";
import type { SecretUploader } from "../ports";

export type SecretContent = { kind: "text"; text: string } | { kind: "file"; file: File };

export interface CreateOptions {
  ttlSeconds: number;
  /** Null : pas de phrase de passe. */
  passphrase: string | null;
  /** Origine du site, pour composer le lien. */
  origin: string;
  onProgress?: ((fraction: number) => void) | undefined;
  /** La connexion a lâché pendant l'envoi d'un fichier, qui attend son retour (vrai), ou repart (faux). */
  onWaiting?: ((waiting: boolean) => void) | undefined;
  signal?: AbortSignal | undefined;
}

export interface CreatedSecret {
  /** À envoyer : il contient la clé, et s'ouvre une fois. */
  link: string;
  /** À garder pour soi : il ne permet pas de lire le secret, mais de voir s'il l'a été, ou de l'effacer avant. */
  followLink: string;
  expiresAt: number;
  hasPassphrase: boolean;
  /** Le fichier envoyé, rappelé à côté du lien ; null pour un texte. */
  file: { name: string; size: number } | null;
}

export async function createSecret(
  uploader: SecretUploader,
  content: SecretContent,
  options: CreateOptions,
): Promise<CreatedSecret> {
  const { signal } = options;
  const master = newMasterSecret();
  const passphrase = options.passphrase === null || normalizePassphrase(options.passphrase) === "" ? undefined : options.passphrase;
  const keys = await deriveSecretKeys(master, passphrase);
  const follow = await newFollowToken();
  const announced = { tokenHash: keys.tokenHash, followHash: follow.tokenHash, ttlSeconds: options.ttlSeconds };
  signal?.throwIfAborted();

  let created: CreatedResponse;
  let sentFile: CreatedSecret["file"] = null;
  if (content.kind === "text") {
    const ciphertext = await encryptText(keys, content.text);
    signal?.throwIfAborted();
    created = await uploader.createText({ ...announced, ciphertext: toBase64Url(ciphertext) }, signal);
  } else {
    const { file } = content;
    sentFile = { name: clampFileName(cleanFileName(file.name)), size: file.size };
    const encryptor = new FileEncryptor(keys, file, { name: sentFile.name, type: file.type, size: file.size });
    const { id } = await uploader.startFile({ ...announced, size: encryptor.ciphertextBytes, partCount: encryptor.partCount }, signal);
    // L'avancement suit les octets partis, pas seulement les morceaux finis : un
    // fichier d'un seul morceau avance aussi. Il ne recule pas quand un morceau repart.
    let sentBefore = 0;
    let shown = 0;
    const report = (bytesSent: number) => {
      shown = Math.max(shown, Math.min(bytesSent / encryptor.ciphertextBytes, 1));
      options.onProgress?.(shown);
    };
    for (let part = 1; part <= encryptor.partCount; part++) {
      signal?.throwIfAborted();
      // Chiffré une seule fois : un nouvel essai renvoie exactement ces octets.
      const bytes = await encryptor.encryptPart(part);
      await uploader.uploadPart(id, part, bytes, signal, { onSent: (partBytes) => report(sentBefore + partBytes), onWaiting: options.onWaiting });
      sentBefore += bytes.byteLength;
      report(sentBefore);
    }
    created = await uploader.completeFile(id, signal, { onWaiting: options.onWaiting });
  }
  options.onProgress?.(1);
  const hasPassphrase = passphrase !== undefined;
  const link = buildLink(options.origin, { id: created.id, master, hasPassphrase });
  const followLink = buildFollowLink(options.origin, { id: created.id, token: follow.token });
  return { link, followLink, expiresAt: created.expiresAt, hasPassphrase, file: sentFile };
}
