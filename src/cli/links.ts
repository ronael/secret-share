/**
 * Lire un lien donné au terminal, comme le fait la page du site : un lien abîmé se reconnaît ici,
 * avant toute demande au serveur, où chaque essai raté compterait.
 */
import {
  type FollowLink,
  LINK_FORMAT,
  type OwnerLink,
  parseFollowFragment,
  parseLinkFragment,
  parseOwnerFragment,
  parseRequestFragment,
  type RequestLink,
  type SecretLink,
} from "../crypto";
import { isLocal } from "../shared/local-host";
import { trimEndWhere } from "../shared/trim-end";

/** Un lien entier, qui mène à une adresse sûre. */
export type Link =
  | { kind: "secret"; origin: string; link: SecretLink }
  /** Suivre un secret qu'on a envoyé, ou l'effacer. */
  | { kind: "follow"; origin: string; link: FollowLink }
  /** Répondre à une demande de secret. */
  | { kind: "request"; origin: string; link: RequestLink }
  /** Le lien privé d'une demande : en lire la réponse, ou l'annuler. */
  | { kind: "owner"; origin: string; link: OwnerLink };

export type LinkKind = Link["kind"];

export type GivenLink =
  | Link
  /** `as` : la sorte de lien que c'était. */
  | { kind: "damaged"; as: LinkKind }
  | { kind: "newer" }
  | { kind: "insecure" };

/** La lettre par laquelle commence un lien, après le « # », dit ce qu'il permet (docs/format.md). */
const KINDS: Readonly<Record<string, LinkKind>> = { v: "secret", s: "follow", d: "request", r: "owner" };

/**
 * L'adresse d'une instance ; null si l'échange pourrait y être lu ou modifié en route. Elle doit
 * être entière : `URL` lirait aussi « https:pli.exemple », qui peut être un nom de fichier.
 */
export function secureOrigin(address: string): string | null {
  const url = /^https?:\/\//i.test(address) ? URL.parse(address) : null;
  if (url === null) return null;
  return url.protocol === "https:" || (url.protocol === "http:" && isLocal(url)) ? url.origin : null;
}

/** Certaines messageries entourent un lien de chevrons, et cmd.exe garde les apostrophes. */
function bare(text: string): string {
  return trimEndWhere(text.trim().replace(/^['"<]+/, ""), (character) => `'">`.includes(character));
}

/** Une adresse, entière ou non : ni un nom de fichier, ni un mot de passe. */
export function looksLikeLink(text: string): boolean {
  return /^https?:/i.test(bare(text));
}

function read(kind: LinkKind, fragment: string, origin: string): Link | null {
  switch (kind) {
    case "secret": {
      const link = parseLinkFragment(fragment);
      return link && { kind, origin, link };
    }
    case "follow": {
      const link = parseFollowFragment(fragment);
      return link && { kind, origin, link };
    }
    case "request": {
      const link = parseRequestFragment(fragment);
      return link && { kind, origin, link };
    }
    case "owner": {
      const link = parseOwnerFragment(fragment);
      return link && { kind, origin, link };
    }
  }
}

export function parseGivenLink(text: string): GivenLink {
  // Le « # » récrit en « %23 » se répare : contrairement au navigateur, on n'a encore rien envoyé.
  const address = bare(text).replace(/%23/gi, "#");
  const fragment = URL.parse(address)?.hash ?? "";
  const [, letter = "", format = ""] = /^#([vsdr])(\d{1,3})\./i.exec(fragment) ?? [];
  if (Number(format) > LINK_FORMAT) return { kind: "newer" };

  const kind = KINDS[letter.toLowerCase()] ?? "secret";
  const origin = secureOrigin(address);
  const found = read(kind, fragment, origin ?? "");
  if (found === null) return { kind: "damaged", as: kind };
  return origin === null ? { kind: "insecure" } : found;
}
