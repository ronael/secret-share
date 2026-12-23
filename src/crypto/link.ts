/**
 * Lien d'un secret : https://<domaine>/#v1.<identifiant>.<M en base64url>[.p].<contrôle>
 *
 * L'identifiant, tiré par le serveur, dit où est le contenu chiffré ; M, tiré par le
 * navigateur, sert à le déchiffrer. Le fragment (après #) n'est jamais envoyé par le
 * navigateur, ni dans une requête, ni dans l'en-tête Referer : la page n'en transmet
 * que l'identifiant. Le suffixe « .p » signale une phrase de passe.
 *
 * Les quatre derniers caractères contrôlent tout ce qui les précède. Un lien abîmé en
 * route (caractère changé, perdu ou inversé, fin coupée, « .p » oublié) se reconnaît
 * donc ici, avant toute demande au serveur : sinon, chaque clic compterait un essai
 * raté, et le cinquième effacerait le secret sans que personne l'ait lu.
 */
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import { isSecretId } from "../shared/protocol";
import type { Bytes } from "./bytes";
import { MASTER_BYTES } from "./keys";

/** Format des liens que ce code sait lire. Un format plus récent n'est jamais deviné. */
export const LINK_FORMAT = 1;
const FRAGMENT_PATTERN = /^(v1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})(\.p)?)\.([A-Za-z0-9_-]{4})$/;

/**
 * CRC-24 d'OpenPGP (RFC 4880, 6.1) du corps du lien, en quatre caractères base64url.
 * Il repère à coup sûr toute erreur groupée sur moins de 24 bits, donc un caractère
 * changé ou deux caractères voisins inversés ; une autre erreur passe une fois sur
 * seize millions. Ce n'est pas une protection contre une modification voulue : celle-ci
 * fait échouer le jeton ou le déchiffrement.
 */
export function checkCode(body: string): string {
  let crc = 0xb704ce;
  for (let index = 0; index < body.length; index++) {
    crc ^= body.charCodeAt(index) << 16;
    for (let bit = 0; bit < 8; bit++) {
      crc <<= 1;
      if (crc & 0x1000000) crc ^= 0x1864cfb;
    }
  }
  return toBase64Url(new Uint8Array([(crc >> 16) & 0xff, (crc >> 8) & 0xff, crc & 0xff]));
}

export interface SecretLink {
  readonly id: string;
  readonly master: Bytes;
  readonly hasPassphrase: boolean;
}

/** Ce qui suit le « # » : tout le lien, sauf l'adresse du site. */
export function linkFragment({ id, master, hasPassphrase }: SecretLink): string {
  // L'identifiant vient du serveur : mal formé, il donnerait un lien que personne ne pourrait ouvrir.
  if (!isSecretId(id)) throw new RangeError("Identifiant de secret invalide");
  if (master.length !== MASTER_BYTES) throw new RangeError("Le secret maître doit faire 32 octets");
  const body = `v1.${id}.${toBase64Url(master)}${hasPassphrase ? ".p" : ""}`;
  return `${body}.${checkCode(body)}`;
}

export function buildLink(origin: string, link: SecretLink): string {
  return `${origin}/#${linkFragment(link)}`;
}

/**
 * Le format qu'annonce un fragment (« v2.… » : 2), même s'il est illisible ; null
 * s'il n'en annonce aucun. Sert à dire qu'un lien vient d'une version plus récente.
 */
export function linkFormatOf(fragment: string): number | null {
  const match = /^#?v(\d{1,3})\./.exec(fragment);
  return match?.[1] === undefined ? null : Number(match[1]);
}

/** Lit un fragment (avec ou sans #). Renvoie null s'il n'est pas un lien valide, ou s'il a été abîmé. */
export function parseLinkFragment(fragment: string): SecretLink | null {
  const match = FRAGMENT_PATTERN.exec(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  const [, body, id, encoded, suffix, check] = match ?? [];
  if (body === undefined || id === undefined || encoded === undefined || check !== checkCode(body)) return null;
  if (!isSecretId(id)) return null;
  try {
    const master = fromBase64Url(encoded);
    return master.length === MASTER_BYTES ? { id, master, hasPassphrase: suffix === ".p" } : null;
  } catch {
    return null;
  }
}
