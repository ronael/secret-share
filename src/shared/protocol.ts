/**
 * Contrat HTTP entre le navigateur et le Worker. Les valeurs binaires circulent
 * en base64url. Le serveur ne reçoit jamais une clé : seulement l'empreinte d'un
 * jeton d'ouverture et des données chiffrées. En retour, il donne au secret son
 * identifiant.
 */
import { toBase64Url } from "./base64url";

/** Identifiant d'un secret, qui lui sert d'adresse : 16 octets en base64url. */
export const SECRET_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
/** Jeton (ou empreinte de jeton) : 32 octets en base64url. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Tire au hasard l'identifiant d'un nouveau secret. C'est le travail du serveur, jamais
 * celui de la personne qui crée : si elle pouvait le choisir, un vieux lien resservirait
 * à livrer un autre contenu, que le destinataire croirait venu de l'expéditeur.
 */
export function newSecretId(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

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
  status: (id: string) => `/api/status/${id}`,
  open: (id: string) => `/api/open/${id}`,
  download: (id: string) => `/api/download/${id}`,
} as const;

export interface NewTextRequest {
  tokenHash: string;
  ttlSeconds: number;
  /** IV, texte chiffré et étiquette, en base64url. */
  ciphertext: string;
}

export interface NewFileRequest {
  tokenHash: string;
  ttlSeconds: number;
  /** Taille totale du fichier chiffré, en octets. */
  size: number;
  partCount: number;
}

/** Le fichier est attendu à cet identifiant, morceau par morceau. */
export interface StartedFileResponse {
  id: string;
}

export interface CreatedResponse {
  id: string;
  /** Date d'expiration, en millisecondes depuis l'époque Unix. */
  expiresAt: number;
}

/**
 * Ce qu'un détenteur du lien peut savoir avant d'ouvrir, sans rien consommer :
 * la page d'ouverture dit tout de suite si le secret est encore là. Une question,
 * pas une action : la réponse est toujours 200, l'état est dans le corps.
 */
export type StatusResponse =
  | {
      state: "sealed";
      kind: "text" | "file";
      /** Date d'expiration, en millisecondes depuis l'époque Unix. */
      expiresAt: number;
      /** Taille du fichier chiffré, en octets ; null pour un texte. */
      size: number | null;
    }
  | { state: "gone"; reason?: GoneReason };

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
  | "rate-limited"
  | "daily-limit"
  | "not-found"
  | "unavailable";

/**
 * Pourquoi un secret n'est plus là : ouvert, expiré sans avoir été lu, ou effacé
 * après trop d'essais. Le serveur ne le sait que pendant `limits.tombstoneSeconds`,
 * sans rien garder de la taille ni du contenu. Absente, la raison est inconnue :
 * lien erroné, ou trop ancien.
 */
export type GoneReason = "opened" | "expired" | "attempts";

export function isGoneReason(value: unknown): value is GoneReason {
  return value === "opened" || value === "expired" || value === "attempts";
}

export interface ErrorResponse {
  error: ErrorCode;
  /** Essais restants, après un jeton refusé. */
  attemptsLeft?: number;
  /** Avec « gone », quand le serveur la connaît. */
  reason?: GoneReason;
}
