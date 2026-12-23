/**
 * Lire un lien donné au terminal, comme le fait la page du site : un lien abîmé se reconnaît ici,
 * avant toute demande au serveur, où chaque essai raté compterait.
 */
import {
  type FollowLink,
  isFollowFragment,
  LINK_FORMAT,
  linkFormatOf,
  parseFollowFragment,
  parseLinkFragment,
  type SecretLink,
} from "../crypto";
import { isLocal } from "../shared/local-host";
import { trimEndWhere } from "../shared/trim-end";

export type GivenLink =
  | { kind: "secret"; origin: string; link: SecretLink }
  | { kind: "follow"; origin: string; link: FollowLink }
  /** `follow` : un lien de suivi, et non celui d'un secret. */
  | { kind: "damaged"; follow: boolean }
  | { kind: "newer" }
  | { kind: "insecure" };

/** L'adresse d'une instance ; null si l'échange pourrait y être lu ou modifié en route. */
export function secureOrigin(address: string): string | null {
  const url = URL.parse(address);
  if (url === null) return null;
  return url.protocol === "https:" || (url.protocol === "http:" && isLocal(url)) ? url.origin : null;
}

export function parseGivenLink(text: string): GivenLink {
  // Certaines messageries entourent un lien de chevrons, et cmd.exe garde les apostrophes. Le
  // « # » récrit en « %23 » se répare : contrairement au navigateur, on n'a encore rien envoyé.
  const bare = trimEndWhere(text.trim().replace(/^['"<]+/, ""), (character) => `'">`.includes(character));
  const address = bare.replace(/%23/i, "#");
  const fragment = URL.parse(address)?.hash ?? "";
  const origin = secureOrigin(address);

  if (isFollowFragment(fragment)) {
    const link = parseFollowFragment(fragment);
    if (link === null) return { kind: "damaged", follow: true };
    return origin === null ? { kind: "insecure" } : { kind: "follow", origin, link };
  }
  const link = parseLinkFragment(fragment);
  if (link === null) return (linkFormatOf(fragment) ?? 0) > LINK_FORMAT ? { kind: "newer" } : { kind: "damaged", follow: false };
  return origin === null ? { kind: "insecure" } : { kind: "secret", origin, link };
}
