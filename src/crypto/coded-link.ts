/**
 * La forme commune des liens autres que celui d'un secret (link.ts) :
 *
 *   https://<domaine>/#<lettre>1.<identifiant>.<32 octets en base64url>.<contrôle>
 *
 *   s1 : suivre un secret qu'on a envoyé, sans pouvoir le lire (follow-link.ts)
 *   d1 : répondre à une demande (request.ts)
 *   r1 : lire la réponse à sa demande (request.ts)
 *
 * Tout est dans le fragment, que le navigateur n'envoie jamais, et les quatre derniers
 * caractères reconnaissent un lien abîmé.
 */
import { isSecretId, isToken } from "../shared/protocol";
import { checkCode } from "./link";

type Letter = "s" | "d" | "r";

const PATTERN = /^(([sdr])1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43}))\.([A-Za-z0-9_-]{4})$/;

export interface CodedLink {
  readonly id: string;
  /** 32 octets, en base64url. */
  readonly token: string;
}

export function buildCodedLink(letter: Letter, origin: string, { id, token }: CodedLink): string {
  if (!isSecretId(id) || !isToken(token)) throw new RangeError("Identifiant ou jeton invalide");
  const body = `${letter}1.${id}.${token}`;
  return `${origin}/#${body}.${checkCode(body)}`;
}

/** Ce fragment vient-il d'un lien de cette sorte, même abîmé, ou d'une version plus récente ? */
export function isCodedFragment(letter: Letter, fragment: string): boolean {
  return new RegExp(`^#?${letter}\\d{1,3}\\.`, "i").test(fragment);
}

/** Lit un fragment (avec ou sans #). Renvoie null s'il n'est pas un lien de cette sorte, ou s'il a été abîmé. */
export function parseCodedFragment(letter: Letter, fragment: string): CodedLink | null {
  const match = PATTERN.exec(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  const [, body, found, id, token, check] = match ?? [];
  if (body === undefined || found !== letter || check !== checkCode(body)) return null;
  return isSecretId(id) && isToken(token) ? { id, token } : null;
}
