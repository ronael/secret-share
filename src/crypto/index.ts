/**
 * Noyau de chiffrement partagé par les features du navigateur.
 * Seul WebCrypto est utilisé : aucune dépendance, rien qui parte sur le réseau.
 */
export type { Bytes } from "./bytes";
export { CryptoError, type CryptoErrorCode } from "./errors";
export { clampFileName, cleanFileName, FileDecryptor, FileEncryptor, type DecryptedFile, type FileContent, type FileHeader } from "./file";
export { buildFollowLink, type FollowLink, isFollowFragment, newFollowToken, parseFollowFragment } from "./follow-link";
export { deriveSecretKeys, newMasterSecret, normalizePassphrase, passphraseLength, type SecretKeys } from "./keys";
export { buildLink, LINK_FORMAT, linkFormatOf, linkFragment, parseLinkFragment, type SecretLink } from "./link";
export { decryptText, encryptText, textByteLength } from "./text";
export {
  acceptInvitation,
  answerToken,
  buildOwnerLink,
  buildRequestLink,
  isOwnerFragment,
  isRequestFragment,
  type Keyring,
  type NewRequest,
  newRequest,
  openAnswer,
  openKeyring,
  ownerToken,
  parseOwnerFragment,
  parseRequestFragment,
  type RequestLink,
  sealAnswer,
  type SealedRequest,
} from "./request";
export {
  openWithPasskey,
  openWithPassphrase,
  PASSKEY_VALUE_BYTES,
  type PassphraseLock,
  passphraseLock,
  sealForPasskey,
  sealForPassphrase,
} from "./spare-key";
