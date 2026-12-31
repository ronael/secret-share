/**
 * Contrat HTTP entre le Worker et ce qui l'appelle, la page ou l'outil en ligne de
 * commande. Les valeurs binaires circulent en base64url. Le serveur ne reçoit jamais
 * une clé : seulement des empreintes de jetons et des données chiffrées. En retour, il
 * donne au secret son identifiant.
 */
import { toBase64Url } from "./base64url";

/**
 * Identifiant d'un secret, qui lui sert d'adresse : 16 octets en base64url. Le dernier
 * caractère n'a que quatre valeurs possibles : une valeur a une seule écriture.
 */
export const SECRET_ID_PATTERN = /^[A-Za-z0-9_-]{21}[AQgw]$/;
/** Jeton (ou empreinte de jeton) : 32 octets en base64url. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

/**
 * Tire au hasard l'identifiant d'un nouveau secret. C'est le travail du serveur, jamais
 * celui de la personne qui crée : si elle pouvait le choisir, un vieux lien resservirait
 * à livrer un autre contenu, que le destinataire croirait venu de l'expéditeur.
 */
export function newSecretId(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * Tire au hasard le jeton d'une page qui ouvre un secret. Elle le garde dans l'état de son
 * onglet le temps de tout recevoir : si la connexion lâche en route, ou si la page est
 * rechargée, il prouve que c'est bien elle qui redemande le contenu. Sans le lien, il n'ouvre rien.
 */
export function newReaderToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function isSecretId(value: unknown): value is string {
  return typeof value === "string" && SECRET_ID_PATTERN.test(value);
}

export function isToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

/** Un fichier chiffré arrive toujours sous ce type. Sous un autre, c'est la page d'un intermédiaire, et le serveur garde encore le fichier. */
export function isEncryptedFile(contentType: string | null | undefined): boolean {
  return /^application\/octet-stream\s*(?:;|$)/i.test(contentType ?? "");
}

export const apiPaths = {
  service: "/api/service",
  newText: "/api/new/text",
  newFile: "/api/new/file",
  filePart: (partNumber: number) => `/api/new/file/parts/${partNumber}`,
  fileComplete: "/api/new/file/complete",
  status: "/api/status",
  open: "/api/open",
  download: "/api/download",
  received: "/api/received",
  withdraw: "/api/withdraw",
  newRequest: "/api/new/request",
  requestStatus: "/api/request/status",
  requestAnswer: "/api/request/answer",
  requestCollect: "/api/request/collect",
  requestCancel: "/api/request/cancel",
  requestSpareKey: "/api/request/spare-key",
  requestUnlock: "/api/request/unlock",
} as const;

export const SECRET_ID_HEADER = "Secret-Id";

/**
 * Désigne un secret, ou une demande, au serveur par un en-tête, jamais dans l'adresse demandée. Les adresses
 * finissent dans des journaux, comme ceux d'une entreprise qui inspecte ses connexions, et
 * l'identifiant suffit à épuiser les essais d'un secret, donc à le détruire.
 */
export function secretHeader(id: string): Record<string, string> {
  return { [SECRET_ID_HEADER]: id };
}

/**
 * Ce que le service peut encore recevoir avant minuit UTC : tout (« ready ») ; tout, sauf les plus gros
 * fichiers (« limited ») ; rien de nouveau (« full »), mais ce qui attend s'ouvre encore. Une panne n'en
 * fait pas partie : c'est l'erreur « unavailable ».
 */
export const SERVICE_STATES = ["ready", "limited", "full"] as const;
export type ServiceState = (typeof SERVICE_STATES)[number];

export function isServiceState(value: unknown): value is ServiceState {
  return (SERVICE_STATES as readonly unknown[]).includes(value);
}

export interface ServiceResponse {
  state: ServiceState;
}

/** Ce que toute création annonce. */
export interface NewSecretRequest {
  /** Empreinte du jeton d'ouverture. */
  tokenHash: string;
  /**
   * Empreinte du jeton de suivi, qui permet à l'expéditeur de reprendre son secret. Une page
   * chargée avant son arrivée ne l'envoie pas : le secret se crée quand même, sans suivi.
   */
  followHash: string;
  ttlSeconds: number;
}

export interface NewTextRequest extends NewSecretRequest {
  /** IV, texte chiffré et étiquette, en base64url. */
  ciphertext: string;
}

export interface NewFileRequest extends NewSecretRequest {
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
  /** Voir `newReaderToken`. Pour un fichier, il autorise ensuite le téléchargement. */
  readerToken: string;
}

export type OpenResponse = { kind: "text"; ciphertext: string } | { kind: "file"; size: number };

/** La page a tout reçu et tout déchiffré : le serveur n'a plus rien à garder. */
export interface ReceivedRequest {
  readerToken: string;
}

export interface ReceivedResponse {
  /** Vrai si le contenu chiffré est effacé ; sinon, il le sera au plus tard à l'échéance. */
  erased: boolean;
}

/**
 * L'expéditeur reprend un secret que personne n'a ouvert. La réponse dit ce qu'il est devenu,
 * comme `StatusResponse` : repris, ou déjà ouvert s'il est trop tard.
 */
export interface WithdrawRequest {
  followToken: string;
}

/**
 * Demander un secret (src/crypto/request.ts) : le serveur garde des données chiffrées de taille
 * fixe et deux empreintes, celle du jeton qui permet de répondre et celle du jeton qui permet
 * de lire la réponse.
 */
export interface NewRequestRequest {
  ownerHash: string;
  answerHash: string;
  invitation: string;
  keyring: string;
}

/** Pourquoi une demande n'est plus là : annulée par qui l'a faite, ou trop ancienne. */
export const REQUEST_GONE_REASONS = ["cancelled", "expired"] as const;
export type RequestGoneReason = (typeof REQUEST_GONE_REASONS)[number];
/** Comme pour un secret : sans raison, le serveur n'a pas trace de cette demande. */
type RequestGoneState = { state: "gone"; reason?: RequestGoneReason };

/**
 * Par quoi la personne qui a fait une demande peut la retrouver sans son lien privé
 * (src/crypto/spare-key.ts). `passkey` : le double de sa clé, que seule sa passkey ouvre.
 * `passphrase` : il en existe un autre, que le serveur ne donne que contre un jeton ; faux, trop
 * d'essais l'ont effacé.
 */
export interface SpareKeys {
  passkey?: string;
  passphrase?: boolean;
}

/** Ce que voit qui a reçu le lien d'une demande. `invitation` : de quoi chiffrer la réponse. */
export type RequestStatusResponse =
  | ({ state: "waiting"; expiresAt: number; invitation: string } & SpareKeys)
  | ({ state: "answered" } & SpareKeys)
  | RequestGoneState;

export interface AnswerRequest {
  token: string;
  /** Le lien du secret déposé, chiffré pour qui l'a demandé. */
  answer: string;
}

/** Une autre réponse est arrivée avant : l'erreur « conflict ». */
export type AnswerResponse = { state: "answered" } | RequestGoneState;

/** Pour qui a demandé : lire la réponse (« collect »), ou annuler (« cancel »). */
export interface OwnerRequest {
  token: string;
}

/** `pauseSeconds`, les jours chargés : la plus longue pause que peut prendre, avant de redemander, qui attend une réponse. */
export type CollectResponse =
  | ({ state: "waiting"; expiresAt: number; keyring: string; pauseSeconds?: number } & SpareKeys)
  | ({ state: "answered"; expiresAt: number; keyring: string; answer: string } & SpareKeys)
  | RequestGoneState;

/** « answered » : trop tard pour annuler, la réponse est là. */
export type CancelResponse = { state: "answered" } | RequestGoneState;

/** Un double de la clé du lien privé, et ce qui l'ouvrira. `tokenHash` : l'empreinte du jeton tiré de la phrase de passe. */
export type SpareKey = { kind: "passkey"; spareKey: string } | { kind: "passphrase"; spareKey: string; tokenHash: string };

/**
 * Dépose ce double, avec le jeton du lien privé. Un nouveau remplace l'ancien de la même sorte. Une phrase dont
 * les essais sont épuisés, ou trop de dépôts et d'essais sur cette demande : l'erreur « conflict ».
 */
export type SpareKeyRequest = OwnerRequest & SpareKey;
export type SpareKeyResponse = { state: "kept" } | RequestGoneState;

/**
 * Le double de la clé contre le jeton tiré de la phrase de passe. Un jeton faux est compté :
 * « bad-token », avec les essais qui restent ; zéro, cette phrase n'ouvre plus rien.
 */
export type UnlockResponse = { state: "unlocked"; spareKey: string } | RequestGoneState;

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
  | "line-limit"
  | "not-found"
  | "unavailable";

/**
 * Pourquoi un secret n'est plus là : ouvert, expiré sans avoir été lu, effacé après trop
 * d'essais, ou repris par son expéditeur avant d'être lu (« withdrawn »). « unreceived »
 * n'est dit qu'à la page qui l'avait ouvert : le délai pour tout recevoir est passé, et
 * personne d'autre ne l'a lu. Le serveur ne sait tout cela que pendant
 * `limits.tombstoneSeconds`, sans rien garder de la taille ni du contenu. Absente, la raison
 * est inconnue : lien erroné, ou trop ancien.
 */
export const GONE_REASONS = ["opened", "expired", "attempts", "withdrawn", "unreceived"] as const;
export type GoneReason = (typeof GONE_REASONS)[number];

export function isGoneReason(value: unknown): value is GoneReason {
  return (GONE_REASONS as readonly unknown[]).includes(value);
}

export interface ErrorResponse {
  error: ErrorCode;
  /** Essais restants, après un jeton refusé. */
  attemptsLeft?: number;
  /** Avec « gone », quand le serveur la connaît. */
  reason?: GoneReason;
}
