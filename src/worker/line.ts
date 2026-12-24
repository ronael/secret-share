/**
 * Reconnaître une connexion internet, pour que personne ne prenne toute la place : une clé pour la
 * minute, que garde le compteur de Cloudflare, et un numéro pour la journée, que garde le compteur
 * du jour. Le Worker ne garde ni ne journalise l'adresse IP dont il les tire.
 */

/**
 * Combien de numéros a une journée, soit 14 bits : quelque 262 000 adresses IPv4 partagent chacun
 * d'eux. C'est assez pour voir qu'une connexion crée sans arrêt, et trop peu pour désigner quelqu'un.
 */
export const LINE_NUMBERS = 2 ** 14;

/** Tor donne une autre adresse à qui la demande, gratuitement : tous ses visiteurs se partagent ces quelques numéros. */
export const TOR_NUMBERS = 16;

/** Les groupes d'une adresse IPv6, sans zéro en tête ; null pour une adresse IPv4, même écrite en IPv6 (::ffff:203.0.113.7). */
function ipv6Groups(address: string): string[] | null {
  if (!address.includes(":") || address.includes(".")) return null;
  const [head = "", tail] = address.toLowerCase().split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.map((group) => group.replace(/^0+(?=.)/, ""));
}

/**
 * La clé du compteur par minute. Un abonné IPv6 reçoit tout un bloc, un /56 le plus souvent
 * (RIPE-690), soit 256 réseaux /64, et peut changer d'adresse à chaque requête : en IPv6, c'est ce
 * bloc qui compte. Une adresse IPv4, même écrite en IPv6, compte telle quelle.
 */
export function creationLimitKey(address: string): string {
  const groups = ipv6Groups(address);
  if (groups === null) return address;
  // 56 bits : trois groupes, et les deux premiers chiffres du quatrième.
  const fourth = `${(groups[3] ?? "0").padStart(4, "0").slice(0, 2)}00`.replace(/^0+(?=.)/, "");
  return `${[...groups.slice(0, 3), fourth].join(":")}::/56`;
}

async function drawnFrom(text: string, count: number): Promise<number> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new DataView(digest).getUint16(0) % count;
}

/**
 * Le numéro d'une connexion ce jour-là, qui n'a rien à voir avec celui de la veille. En IPv6, tout un
 * bloc /48 a le même : un tunnel gratuit en donne un entier, de quoi se faire passer pour 256 abonnés.
 */
export async function lineNumber(address: string, day: string, viaTor = false): Promise<number> {
  const network = ipv6Groups(address)?.slice(0, 3).join(":") ?? address.slice(address.lastIndexOf(":") + 1);
  const connection = `${day} ${network}`;
  return drawnFrom(viaTor ? `${day} Tor ${await drawnFrom(connection, TOR_NUMBERS)}` : connection, LINE_NUMBERS);
}
