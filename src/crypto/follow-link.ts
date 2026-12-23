/**
 * Lien de suivi d'un secret : https://<domaine>/#s1.<identifiant>.<jeton en base64url>.<contrôle>
 *
 * Il est pour la personne qui a créé le secret : voir s'il a été lu, ou l'effacer avant qu'il
 * le soit. Son jeton est tiré au hasard, sans aucun rapport avec la clé. Le lien de suivi ne
 * permet donc pas de lire le secret, et le lien du secret ne permet pas de se faire passer
 * pour l'expéditeur. Le serveur ne garde que l'empreinte du jeton.
 */
import { randomBytes } from "./bytes";
import { buildCodedLink, type CodedLink, isCodedFragment, parseCodedFragment } from "./coded-link";
import { type Token, tokenOf } from "./token";

const FOLLOW_TOKEN_BYTES = 32;

/** `token` : le jeton de suivi, envoyé seulement pour effacer le secret. */
export type FollowLink = CodedLink;

export function newFollowToken(): Promise<Token> {
  return tokenOf(randomBytes(FOLLOW_TOKEN_BYTES));
}

export function buildFollowLink(origin: string, link: FollowLink): string {
  return buildCodedLink("s", origin, link);
}

/** Ce fragment vient-il d'un lien de suivi, même abîmé ? Celui d'un secret commence par « v ». */
export function isFollowFragment(fragment: string): boolean {
  return isCodedFragment("s", fragment);
}

/** Lit un fragment (avec ou sans #). Renvoie null s'il n'est pas un lien de suivi, ou s'il a été abîmé. */
export function parseFollowFragment(fragment: string): FollowLink | null {
  return parseCodedFragment("s", fragment);
}
