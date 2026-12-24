/**
 * Tailles du format chiffré, partagées par le Worker, la page et l'outil en ligne de commande.
 * Un fichier chiffré est une suite de blocs de taille fixe ; R2 les reçoit par
 * morceaux de `partRecords` blocs, tous de même taille sauf le dernier.
 */
import { projectConfig } from "../project/config/index";

/** Étiquette d'authentification AES-GCM. */
export const GCM_TAG_BYTES = 16;
/** Vecteur d'initialisation AES-GCM. */
export const GCM_IV_BYTES = 12;

const { recordBytes, partRecords } = projectConfig.crypto;

export const ENCRYPTED_RECORD_BYTES = recordBytes + GCM_TAG_BYTES;
export const PART_BYTES = partRecords * ENCRYPTED_RECORD_BYTES;

/** Longueur maximale de l'en-tête d'un fichier (nom, type, taille), en octets. */
export const FILE_HEADER_MAX_BYTES = 4 * 1024;

/** Nombre de blocs pour un flux en clair de `plainBytes` octets (au moins un). */
export function recordCountFor(plainBytes: number): number {
  return Math.max(1, Math.ceil(plainBytes / recordBytes));
}

export function partCountFor(ciphertextBytes: number): number {
  return Math.ceil(ciphertextBytes / PART_BYTES);
}

/** Longueur attendue du morceau `partNumber` (à partir de 1), ou null s'il n'existe pas. */
export function expectedPartBytes(ciphertextBytes: number, partNumber: number): number | null {
  const count = partCountFor(ciphertextBytes);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > count) return null;
  return partNumber < count ? PART_BYTES : ciphertextBytes - (count - 1) * PART_BYTES;
}

/**
 * Taille approchée du fichier en clair, d'après sa taille chiffrée. Le dernier
 * bloc étant complété, elle n'est connue qu'à un bloc près : on vise le milieu.
 * La vraie taille arrive avec l'en-tête, au premier bloc déchiffré.
 */
export function approximatePlainBytes(ciphertextBytes: number): number {
  const records = Math.ceil(ciphertextBytes / ENCRYPTED_RECORD_BYTES);
  return Math.max(0, records * recordBytes - recordBytes / 2);
}

/** Taille chiffrée maximale d'un fichier : en-tête maximal et fichier maximal. */
export const FILE_CIPHERTEXT_MAX_BYTES =
  recordCountFor(4 + FILE_HEADER_MAX_BYTES + projectConfig.limits.fileMaxBytes) * ENCRYPTED_RECORD_BYTES;

/** Un fichier chiffré valide est un nombre entier de blocs, dans la limite. */
export function isValidFileCiphertextSize(size: number): boolean {
  return (
    Number.isSafeInteger(size) &&
    size > 0 &&
    size % ENCRYPTED_RECORD_BYTES === 0 &&
    size <= FILE_CIPHERTEXT_MAX_BYTES
  );
}

/** Un texte en clair une fois cadré (4 octets de longueur) et complété : toujours la même taille. */
export const TEXT_PADDED_BYTES = projectConfig.crypto.textPaddedBytes;

/** Taille de tout texte chiffré : IV, texte complété, étiquette. */
export const TEXT_CIPHERTEXT_BYTES = GCM_IV_BYTES + TEXT_PADDED_BYTES + GCM_TAG_BYTES;

export function isValidTextCiphertextSize(size: number): boolean {
  return size === TEXT_CIPHERTEXT_BYTES;
}

/** Clé publique P-256 non compressée (0x04, x, y), et sa clé privée. */
export const PUBLIC_KEY_BYTES = 65;
const KEY_PAIR_BYTES = 32 + PUBLIC_KEY_BYTES;
/** Le fragment d'un lien « v1 » sans phrase de passe, contrôle compris : toujours la même longueur. */
const LINK_FRAGMENT_BYTES = 74;

/** Ce que le serveur garde d'une demande (src/crypto/request.ts). Tailles fixes : il refuse toute autre chose. */
export const INVITATION_BYTES = GCM_IV_BYTES + PUBLIC_KEY_BYTES + GCM_TAG_BYTES;
export const KEYRING_BYTES = GCM_IV_BYTES + KEY_PAIR_BYTES + GCM_TAG_BYTES;
/** Un double de la clé du lien privé (src/crypto/spare-key.ts). */
export const SPARE_KEY_BYTES = GCM_IV_BYTES + 32 + GCM_TAG_BYTES;
export const ANSWER_BYTES = PUBLIC_KEY_BYTES + LINK_FRAGMENT_BYTES + GCM_TAG_BYTES;
