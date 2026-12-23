/**
 * Contrat HTTP entre la page du tableau de bord et son Worker. Tout y est en JSON, les octets en
 * base64url ; les erreurs ont la forme de celles du site (src/shared/protocol.ts).
 */
import type { CountedDay } from "../shared/daily-totals";
import type { GoneReason, RequestGoneReason } from "../shared/protocol";

export const dashboardPaths = {
  totals: "/api/totals",
  site: "/api/site",
  neutralize: "/api/neutralize",
  /** L'entrée : les seules demandes qui se passent de session. */
  challenge: "/api/entrance/challenge",
  enter: "/api/entrance/enter",
  passkey: "/api/entrance/passkey",
  leave: "/api/entrance/leave",
} as const;

/** L'API publique de GitHub, que la page interroge elle-même, sans jeton : le dépôt est public. */
export const GITHUB_API = "https://api.github.com";

/** Les `count` derniers jours UTC, aujourd'hui compris (`?days=60`), ou ceux d'avant ce jour-là (`&before=2026-11-24`). */
export function totalsPath(count: number, before?: string): string {
  const path = `${dashboardPaths.totals}?days=${count}`;
  return before === undefined ? path : `${path}&before=${before}`;
}

export interface TotalsResponse {
  /** Du plus ancien au plus récent, et parfois moins que demandé : le service les rend par paquets. */
  readonly days: readonly CountedDay[];
}

/** Ce qu'a répondu la page d'accueil du site ; `status` null si rien n'est arrivé. */
export interface SiteResponse {
  readonly answers: boolean;
  readonly status: number | null;
}

/** L'identifiant seul : la clé d'un lien signalé ne quitte jamais la page. */
export interface NeutralizeRequest {
  readonly id: string;
}

export interface NeutralizeResponse {
  /** Effacé à l'instant, sans avoir été ouvert. */
  readonly erased: boolean;
  /** Sinon, pourquoi il n'est plus là ; null s'il n'y a aucune trace de lui. */
  readonly reason: GoneReason | RequestGoneReason | null;
}

/** La porte telle que la page la trouve en arrivant : le Worker l'écrit dans cet attribut de `<html>`. */
export const DOOR_ATTRIBUTE = "data-door";
export type Door = "open" | "closed";

/**
 * Les signatures acceptées, numérotées comme dans la norme WebAuthn : ES256, celle des passkeys
 * d'Apple et de Google, et RS256, celle d'anciens PC sous Windows.
 */
export const PASSKEY_ALGORITHMS = [-7, -257] as const;
export type PasskeyAlgorithm = (typeof PASSKEY_ALGORITHMS)[number];

/** `code` : celui d'un lien de création (./setup-link.ts). Sans lui, le défi sert à entrer. */
export interface ChallengeRequest {
  readonly code?: string;
}

/** Ce que la passkey doit signer, et le domaine auquel elle est liée. */
export interface ChallengeResponse {
  readonly challenge: string;
  readonly rpId: string;
}

/** Un défi signé par la passkey : ce que rend `navigator.credentials.get`. */
export interface EnterRequest {
  readonly id: string;
  readonly authenticatorData: string;
  readonly clientData: string;
  readonly signature: string;
}

/**
 * Une passkey toute neuve : ce que rend `navigator.credentials.create`, sans rien en lire. La page
 * pourrait en tirer la clé elle-même, mais c'est cette forme que lisent la plupart des sites, donc
 * celle que les gestionnaires de mots de passe donnent le plus sûrement.
 */
export interface CreatePasskeyRequest {
  readonly code: string;
  readonly attestation: string;
  readonly clientData: string;
}
