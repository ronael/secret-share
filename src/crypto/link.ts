/**
 * Lien d'un secret : https://<domaine>/#v1.<M en base64url>[.p]
 * Le fragment (après #) n'est jamais envoyé au serveur, ni dans une requête,
 * ni dans l'en-tête Referer. Le suffixe « .p » signale une phrase de passe.
 */
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import type { Bytes } from "./bytes";
import { MASTER_BYTES } from "./keys";

const FRAGMENT_PATTERN = /^v1\.([A-Za-z0-9_-]{43})(\.p)?$/;

export interface SecretLink {
  readonly master: Bytes;
  readonly hasPassphrase: boolean;
}

export function linkFragment(master: Uint8Array, hasPassphrase: boolean): string {
  if (master.length !== MASTER_BYTES) throw new RangeError("Le secret maître doit faire 32 octets");
  return `v1.${toBase64Url(master)}${hasPassphrase ? ".p" : ""}`;
}

export function buildLink(origin: string, master: Uint8Array, hasPassphrase: boolean): string {
  return `${origin}/#${linkFragment(master, hasPassphrase)}`;
}

/** Lit un fragment (avec ou sans #). Renvoie null s'il n'est pas un lien valide. */
export function parseLinkFragment(fragment: string): SecretLink | null {
  const match = FRAGMENT_PATTERN.exec(fragment.startsWith("#") ? fragment.slice(1) : fragment);
  const encoded = match?.[1];
  if (encoded === undefined) return null;
  try {
    const master = fromBase64Url(encoded);
    return master.length === MASTER_BYTES ? { master, hasPassphrase: match?.[2] === ".p" } : null;
  } catch {
    return null;
  }
}
