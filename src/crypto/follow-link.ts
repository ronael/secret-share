/**
 * Lien de suivi d'un secret : https://<domaine>/#s1.<identifiant>.<jeton en base64url>.<contrôle>
 *
 * Il est pour la personne qui a créé le secret : voir s'il a été lu, ou l'effacer avant qu'il
 * le soit. Son jeton est tiré au hasard, sans aucun rapport avec la clé. Le lien de suivi ne
 * permet donc pas de lire le secret, et le lien du secret ne permet pas de se faire passer
 * pour l'expéditeur. Le serveur ne garde que l'empreinte du jeton.
 *
 * Comme pour le lien du secret, tout est dans le fragment, que le navigateur n'envoie
 * jamais, et les quatre derniers caractères reconnaissent un lien abîmé.
 */
import { toBase64Url } from "../shared/base64url";
import { isSecretId, isToken } from "../shared/protocol";
import { randomBytes } from "./bytes";
import { checkCode } from "./link";

const FOLLOW_TOKEN_BYTES = 32;
const FRAGMENT_PATTERN = /^(s1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43}))\.([A-Za-z0-9_-]{4})$/;

export interface FollowLink {
  readonly id: string;
  /** Jeton de suivi, en base64url. Envoyé seulement pour effacer le secret. */
  readonly token: string;
}

export interface FollowToken {
  readonly token: string;
  /** SHA-256 du jeton, en base64url : tout ce que le serveur en reçoit à la création. */
  readonly tokenHash: string;
}

export async function newFollowToken(): Promise<FollowToken> {
  const token = randomBytes(FOLLOW_TOKEN_BYTES);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", token));
  return { token: toBase64Url(token), tokenHash: toBase64Url(hash) };
}

export function buildFollowLink(origin: string, { id, token }: FollowLink): string {
  if (!isSecretId(id) || !isToken(token)) throw new RangeError("Identifiant ou jeton de suivi invalide");
  const body = `s1.${id}.${token}`;
  return `${origin}/#${body}.${checkCode(body)}`;
}

/** Ce fragment vient-il d'un lien de suivi, même abîmé ? Celui d'un secret commence par « v ». */
export function isFollowFragment(fragment: string): boolean {
  return /^#?s\d{1,3}\./i.test(fragment);
}

/** Lit un fragment (avec ou sans #). Renvoie null s'il n'est pas un lien de suivi, ou s'il a été abîmé. */
export function parseFollowFragment(fragment: string): FollowLink | null {
  const match = FRAGMENT_PATTERN.exec(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  const [, body, id, token, check] = match ?? [];
  if (body === undefined || check !== checkCode(body)) return null;
  return isSecretId(id) && isToken(token) ? { id, token } : null;
}
