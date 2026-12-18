/**
 * Contrat HTTP entre le navigateur et le Worker. Les valeurs binaires circulent
 * en base64url. Le serveur ne reçoit jamais une clé : seulement un identifiant,
 * l'empreinte d'un jeton d'ouverture et des données chiffrées.
 */

/** Identifiant d'un secret : 16 octets en base64url. */
export const SECRET_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
/** Jeton (ou empreinte de jeton) : 32 octets en base64url. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isSecretId(value: unknown): value is string {
  return typeof value === "string" && SECRET_ID_PATTERN.test(value);
}

export function isToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export const apiPaths = {
  newText: "/api/new/text",
  newFile: "/api/new/file",
  filePart: (id: string, partNumber: number) => `/api/new/file/${id}/parts/${partNumber}`,
  fileComplete: (id: string) => `/api/new/file/${id}/complete`,
  open: (id: string) => `/api/open/${id}`,
  download: (id: string) => `/api/download/${id}`,
} as const;

export interface NewTextRequest {
  id: string;
  tokenHash: string;
  ttlSeconds: number;
  /** IV, texte chiffré et étiquette, en base64url. */
  ciphertext: string;
}

export interface NewFileRequest {
  id: string;
  tokenHash: string;
  ttlSeconds: number;
  /** Taille totale du fichier chiffré, en octets. */
  size: number;
  partCount: number;
}

export interface CreatedResponse {
  /** Date d'expiration, en millisecondes depuis l'époque Unix. */
  expiresAt: number;
}

export interface OpenRequest {
  token: string;
}

export type OpenResponse =
  | { kind: "text"; ciphertext: string }
  | { kind: "file"; size: number; downloadToken: string };

export type ErrorCode =
  | "gone"
  | "bad-token"
  | "invalid-request"
  | "unauthorized"
  | "forbidden"
  | "conflict"
  | "too-large"
  | "not-found"
  | "unavailable";

export interface ErrorResponse {
  error: ErrorCode;
  /** Essais restants, après un jeton refusé. */
  attemptsLeft?: number;
}
