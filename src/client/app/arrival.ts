/**
 * Lire l'adresse à l'arrivée : quel lien a-t-on suivi, et qu'en laisser dans la barre d'adresse ?
 * Rien ici ne touche au navigateur : src/client/main.tsx donne l'adresse telle qu'il l'a trouvée.
 *
 * La lettre qui suit le « # » dit la sorte de lien :
 *
 *   v  un secret à ouvrir           la clé y est : il quitte la barre d'adresse aussitôt
 *   r  la demande qu'on a faite     il ouvre la réponse : il la quitte aussi
 *   s  le suivi d'un secret envoyé  il permet de l'effacer, pas de le lire : il y reste
 *   d  une demande reçue            il permet d'y répondre, pas de lire la réponse : il y reste
 *
 * Les deux premiers, l'onglet les garde dans son propre état tant qu'ils servent : rechargé, il
 * reprend où il en était. L'historique du navigateur, lui, garde le lien visité : aucune page ne
 * peut l'en effacer.
 */
import { isFollowFragment, isOwnerFragment, isRequestFragment } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import { isToken } from "../../shared/protocol";

/** Un secret en cours d'ouverture, jusqu'à ce que tout soit arrivé : le même jeton de lecture reprend l'ouverture commencée. */
export interface KeptLink {
  link: string;
  reader: string;
  /** On a déjà demandé à l'ouvrir. */
  tried: boolean;
  /** C'est la réponse à une demande faite ici. */
  asked: boolean;
  /** Et elle ne s'ouvre que depuis cet onglet : on n'a rien d'autre pour retrouver sa demande. */
  alone: boolean;
  /** Le lien envoyé, si c'est par lui qu'on est revenu à sa demande : l'onglet n'en garde pas plus, sauf le temps d'ouvrir. */
  sentLink: string | null;
}

/** Une demande dont on attend la réponse. */
export interface KeptRequest {
  /** Son lien privé, sans l'adresse du site. */
  request: string;
  /** On l'a copié, ou c'est par lui qu'on est arrivé : fermer l'onglet ne perd rien. */
  copied: boolean;
  /** C'est par lui qu'on est arrivé : la demande est peut-être celle d'un autre, qui l'a donné. */
  byPrivateLink: boolean;
}

export type Arrival =
  | { kind: "secret"; fragment: string; kept: KeptLink | null }
  | { kind: "follow"; fragment: string }
  | { kind: "answer"; fragment: string }
  | { kind: "request"; fragment: string; copied: boolean; byPrivateLink: boolean }
  /** Une application a récrit le « # » en « %23 » : la clé n'était plus à l'abri, elle est partie au serveur avec l'adresse. */
  | { kind: "exposed"; link: "secret" | "request" }
  /** Aucun lien : la page de cette adresse. */
  | { kind: "page" };

export interface Visit {
  pathname: string;
  search: string;
  hash: string;
  /** Ce que l'onglet avait gardé à cette adresse. */
  state: unknown;
  /**
   * On recharge la page, ou on y revient. Chrome garde aussi l'état de l'onglet quand une nouvelle
   * visite aboutit à la même adresse, et celle-là veut la page, pas ce qu'on y faisait.
   */
  resuming: boolean;
}

function fieldsOf(state: unknown): Record<string, unknown> {
  return typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {};
}

function keptLink(state: unknown): KeptLink | null {
  const { link, reader, tried, asked, alone, sentLink } = fieldsOf(state);
  if (typeof link !== "string" || !isToken(reader)) return null;
  return { link, reader, tried: tried === true, asked: asked === true, alone: alone === true, sentLink: typeof sentLink === "string" ? sentLink : null };
}

function keptRequest(state: unknown): KeptRequest | null {
  const { request, copied, byPrivateLink } = fieldsOf(state);
  return typeof request === "string" ? { request, copied: copied === true, byPrivateLink: byPrivateLink === true } : null;
}

/** Ce que l'onglet avait gardé pour cette adresse, et pour elle seule. */
function resumed({ pathname, state }: Visit): Arrival | null {
  if (pathname === projectConfig.paths.open) {
    const kept = keptLink(state);
    return kept === null ? null : { kind: "secret", fragment: kept.link, kept };
  }
  if (!Object.values(projectConfig.pages.request).some(({ path }) => path === pathname)) return null;
  const kept = keptRequest(state);
  return kept === null ? null : { kind: "request", fragment: kept.request, copied: kept.copied, byPrivateLink: kept.byPrivateLink };
}

function followed(fragment: string): Arrival {
  if (isFollowFragment(fragment)) return { kind: "follow", fragment };
  if (isRequestFragment(fragment)) return { kind: "answer", fragment };
  if (isOwnerFragment(fragment)) return { kind: "request", fragment, copied: true, byPrivateLink: true };
  return { kind: "secret", fragment, kept: null };
}

/** `address` : l'adresse à mettre aussitôt dans la barre, avec un état vide ; null s'il n'y a rien à y changer. */
export function readArrival(visit: Visit): { arrival: Arrival; address: string | null } {
  const { pathname, search, hash, state } = visit;
  const [, rewritten, letter] = /^\/%23(([vrsd])\d{1,3}\..*)$/i.exec(pathname) ?? [];
  if (rewritten !== undefined && letter !== undefined) {
    // Un lien qui ne suffit pas à lire sert encore, même passé par le serveur : on le remet d'aplomb.
    if (/[sd]/i.test(letter)) return { arrival: followed(`#${rewritten}`), address: `/#${rewritten}` };
    return { arrival: { kind: "exposed", link: letter.toLowerCase() === "r" ? "request" : "secret" }, address: "/" };
  }
  const here = pathname + search;
  if (hash !== "") {
    const arrival = followed(hash);
    const stays = arrival.kind === "follow" || arrival.kind === "answer";
    if (!stays) return { arrival, address: here };
    return { arrival, address: state === null ? null : here + hash };
  }
  const back = visit.resuming ? resumed(visit) : null;
  if (back !== null) return { arrival: back, address: null };
  return { arrival: { kind: "page" }, address: state === null ? null : here };
}
