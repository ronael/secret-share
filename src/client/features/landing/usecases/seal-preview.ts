/**
 * L'essai de la page d'accueil : chiffrer sur place, exactement comme pour un
 * vrai secret, et montrer ce qui partirait. Rien n'est envoyé : ce cas d'usage
 * n'a aucun port vers le réseau.
 */
import { buildLink, deriveSecretKeys, encryptText, newMasterSecret, type SecretKeys, textByteLength } from "../../../../crypto";
import { toBase64Url } from "../../../../shared/base64url";
import { GCM_IV_BYTES, GCM_TAG_BYTES } from "../../../../shared/layout";
import { newSecretId } from "../../../../shared/protocol";

export interface SealedPreview {
  /** Ce que garderait le serveur, en base64url. */
  ciphertext: string;
  /** Sa taille exacte, une fois rangé ; en route, écrit en base64url, il pèse un tiers de plus. */
  bytes: number;
  /** Celle qu'aurait ce texte chiffré sans être d'abord complété : elle trahirait sa longueur. */
  unpaddedBytes: number;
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
    const unpaddedBytes = GCM_IV_BYTES + textByteLength(text) + GCM_TAG_BYTES;
    return { ciphertext: toBase64Url(sealed), bytes: sealed.length, unpaddedBytes, link };
  };
}
