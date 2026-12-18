export type CryptoErrorCode =
  /** Le contenu dépasse la taille permise. */
  | "too-large"
  /** Les données ne se déchiffrent pas : altérées, tronquées, ou mauvaise clé. */
  | "corrupt";

export class CryptoError extends Error {
  constructor(
    readonly code: CryptoErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CryptoError";
  }
}
