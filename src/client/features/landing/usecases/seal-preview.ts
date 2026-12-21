/**
 * L'essai de la page d'accueil : chiffrer sur place, exactement comme pour un
 * vrai secret, et montrer ce qui partirait. Rien n'est envoyé : ce cas d'usage
 * n'a aucun port vers le réseau.
 */
import { buildLink, deriveSecretKeys, encryptText, newMasterSecret, type SecretKeys } from "../../../../crypto";
import { toBase64Url } from "../../../../shared/base64url";
import { newSecretId } from "../../../../shared/protocol";

export interface SealedPreview {
  /** Ce que recevrait le serveur, en base64url. */
  ciphertext: string;
  /** Taille exacte de ce qui serait envoyé. */
  bytes: number;
  /** Le lien qu'on donnerait au destinataire. */
  link: string;
}

export type SealPreviewFn = (text: string) => Promise<SealedPreview>;

/**
 * Une clé est tirée pour la visite ; chaque appel chiffre avec un nouvel IV. L'identifiant,
 * que donnerait le serveur, est tiré ici de la même façon : ce lien ne mène à rien.
 */
export function createSealPreview(origin: string): SealPreviewFn {
  const master = newMasterSecret();
  const link = buildLink(origin, { id: newSecretId(), master, hasPassphrase: false });
  let keys: Promise<SecretKeys> | null = null;
  return async (text) => {
    keys ??= deriveSecretKeys(master);
    const sealed = await encryptText(await keys, text);
    return { ciphertext: toBase64Url(sealed), bytes: sealed.length, link };
  };
}
