/**
 * Lien d'un secret : https://<domaine>/#v1.<identifiant>.<M en base64url>[.p]
 *
 * L'identifiant, tiré par le serveur, dit où est le contenu chiffré ; M, tiré par le
 * navigateur, sert à le déchiffrer. Le fragment (après #) n'est jamais envoyé par le
 * navigateur, ni dans une requête, ni dans l'en-tête Referer : la page n'en transmet
 * que l'identifiant. Le suffixe « .p » signale une phrase de passe.
 */
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import { isSecretId } from "../shared/protocol";
import type { Bytes } from "./bytes";
import { MASTER_BYTES } from "./keys";

/** Format des liens que ce code sait lire. Un format plus récent n'est jamais deviné. */
export const LINK_FORMAT = 1;
const FRAGMENT_PATTERN = /^v1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})(\.p)?$/;

export interface SecretLink {
  readonly id: string;
  readonly master: Bytes;
  readonly hasPassphrase: boolean;
}

export function buildLink(origin: string, { id, master, hasPassphrase }: SecretLink): string {
  // L'identifiant vient du serveur : mal formé, il donnerait un lien que personne ne pourrait ouvrir.
  if (!isSecretId(id)) throw new RangeError("Identifiant de secret invalide");
  if (master.length !== MASTER_BYTES) throw new RangeError("Le secret maître doit faire 32 octets");
  return `${origin}/#v1.${id}.${toBase64Url(master)}${hasPassphrase ? ".p" : ""}`;
}

/**
 * Le format qu'annonce un fragment (« v2.… » : 2), même s'il est illisible ; null
 * s'il n'en annonce aucun. Sert à dire qu'un lien vient d'une version plus récente.
 */
export function linkFormatOf(fragment: string): number | null {
  const match = /^#?v(\d{1,3})\./.exec(fragment);
  return match?.[1] === undefined ? null : Number(match[1]);
}

/** Lit un fragment (avec ou sans #). Renvoie null s'il n'est pas un lien valide. */
export function parseLinkFragment(fragment: string): SecretLink | null {
  const match = FRAGMENT_PATTERN.exec(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  const [, id, encoded, suffix] = match ?? [];
  if (id === undefined || encoded === undefined) return null;
  try {
    const master = fromBase64Url(encoded);
    return master.length === MASTER_BYTES ? { id, master, hasPassphrase: suffix === ".p" } : null;
  } catch {
    return null;
  }
}
