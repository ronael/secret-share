/**
 * Ce que sait le modèle, et de quoi écrire ses règles. Une adresse abrite un secret ou une
 * demande ; une règle dit ce que le service répond à une action, et ce que devient l'adresse.
 *
 * Seuls les réglages viennent du projet. Les règles, elles, sont écrites sans regarder le code du
 * Worker : une erreur recopiée des deux côtés passerait inaperçue.
 */
import { projectConfig } from "../../../src/project/config/index";
import { ENCRYPTED_RECORD_BYTES, PART_BYTES } from "../../../src/shared/layout";
import { countedBytes } from "../../../src/worker/daily-budget";

export const { limits } = projectConfig;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** Celle de tous les secrets du modèle : ni la durée d'un envoi, ni celle d'une demande. */
export const LIFETIME = DAY;

/** « file2 » : un fichier en deux morceaux. */
export type Creation = "create text" | "create file" | "create file2" | "create request";
/** Le pays de la page qui crée, tel que le dit Cloudflare. */
export const COUNTRY = "BE";
/** Trois pages différentes, chacune avec son jeton de lecture. */
export type Page = "A" | "B" | "C";
/** « wrong » : le jeton d'un autre lien, celui de l'expéditeur au lieu de celui du destinataire, ou l'inverse. */
type Token = "" | " wrong";
/** « other » : un jeton faux de plus, qui n'est celui de personne. */
type Guess = Token | " other";

/** Une action, dans des mots qui se relisent et se rejouent : une suite d'actions est une liste de ces textes. */
export type Action =
  | Creation
  // De même, par un contrôle automatique, qui le déclare.
  | `${Creation} check`
  // Un secret, depuis la page de l'expéditeur puis celle du destinataire.
  | `part ${1 | 2}${"" | " short"}`
  | "complete"
  | "status"
  | `open ${Page}${Guess}`
  | `download ${Page}`
  | `received ${Page}`
  | `withdraw${Token}`
  // Une demande de secret.
  | "look"
  | `answer ${1 | 2}${Token}`
  | `collect${Token}`
  | `cancel${Token}`
  // Un double de la clé du lien privé, déposé par qui a fait la demande, puis celui de la phrase de passe, contre son jeton.
  | `keep ${"passkey" | "passphrase"} ${1 | 2}${Token}`
  | `unlock ${1 | 2}`
  // Le tableau de bord, l'alarme de l'objet, son redémarrage, et le temps qui passe, en millisecondes.
  | "neutralize"
  | "ring"
  | "restart"
  | `clock ${number}`
  // Le sort des prochains appels à R2 : voir bucket.ts.
  | `r2 ${string}`;

export type Box =
  | { readonly is: "nothing" }
  | {
      readonly is: "sending";
      readonly until: number;
      /** Les envois encore permis. */
      readonly sends: number;
      /** Les morceaux arrivés. */
      readonly parts: readonly boolean[];
    }
  /** `guesses` : les jetons faux déjà comptés, chacun avec la page qui l'a donné. */
  | { readonly is: "sealed"; readonly until: number; readonly tries: number; readonly guesses: readonly string[] }
  | { readonly is: "opened"; readonly until: number; readonly by: string; readonly tries: number; readonly guesses: readonly string[] }
  | {
      readonly is: "request";
      readonly until: number;
      readonly answer: string | null;
      /** Le dernier double déposé, de chaque sorte. */
      readonly passkey: string | null;
      readonly passphrase: string | null;
      /** Les essais qui restent à chaque phrase déjà déposée. */
      readonly tries: Readonly<Record<string, number>>;
    }
  /** `missedBy` : la page qui l'avait ouvert, si elle n'a pas confirmé à temps. `erased` faux : R2 n'a pas répondu, le contenu reste à effacer. */
  | { readonly is: "gone"; readonly until: number; readonly why: string; readonly missedBy: string | null; readonly erased: boolean };

export interface World {
  readonly now: number;
  readonly creation: Creation;
  /** C'est un contrôle automatique qui l'a créé. */
  readonly check: boolean;
  readonly box: Box;
  /**
   * Ce que doit dire le compteur de chaque jour, par exemple « 2035-06-10 opened » : 1. En plus,
   * « 2035-06-10 check opened » pour un contrôle, et « 2035-06-10 from BE » pour ce que crée un visiteur.
   */
  readonly counted: Readonly<Record<string, number>>;
}

/** Ce qui s'est passé autour d'une action, et qui permet d'autres réponses que la réponse ordinaire. */
export interface Around {
  /** Un appel à R2 a échoué. */
  readonly broken: boolean;
  /** Les autres actions en cours. */
  readonly beside: readonly string[];
  /** Les heures qu'il a été pendant ce temps : une durée ou une panne peut se compter à chacune. */
  readonly times: readonly number[];
}

/** Les actions qui demandent ce que devient un secret ou une demande. */
export const ASKING = "status open download withdraw look answer collect cancel keep unlock neutralize";

/** Une issue permise : la réponse, et ce que devient l'adresse. */
export type Outcome = readonly [reply: string, world: World];
export type Rule = (world: World, around: Around, ...words: string[]) => Outcome[];

export const only = (reply: string, world: World): Outcome[] => [[reply, world]];
export const each = (reply: string, worlds: readonly World[]): Outcome[] => worlds.map((world) => [reply, world]);
/** Ces issues-là, seulement si l'une de ces actions était en cours. */
export const amid = ({ beside }: Around, verbs: string, permitted: () => Outcome[]): Outcome[] =>
  beside.some((verb) => verbs.split(" ").includes(verb)) ? permitted() : [];

export const become = (world: World, box: Box): World => ({ ...world, box });
export const isLate = ({ box, now }: World): boolean => "until" in box && now >= box.until;

/** Il n'en reste que la raison, jusqu'au minuit UTC qui suit trente jours. */
export const buried = (world: World, reason: string, missedBy: string | null = null, erased = true): World =>
  become(world, { is: "gone", until: Math.ceil((world.now + limits.tombstoneSeconds * 1000) / DAY) * DAY, why: reason, missedBy, erased });

/** Pourquoi un secret ou une demande n'est plus là, dit à cette page ou à n'importe qui. */
export function why({ box, now }: World, page: string | null = null): string {
  if (box.is === "gone") return page !== null && box.missedBy === page ? " unreceived" : box.why;
  if (box.is === "opened") return " opened";
  return (box.is === "sealed" || box.is === "request") && now >= box.until ? " expired" : "";
}

export const isFile = (creation: Creation): boolean => creation.startsWith("create file");
export const partSizes = (creation: Creation): readonly number[] => (creation === "create file2" ? [PART_BYTES, ENCRYPTED_RECORD_BYTES] : [ENCRYPTED_RECORD_BYTES]);
export const fileSize = (creation: Creation): number => partSizes(creation).reduce((total, size) => total + size, 0);

function add(world: World, what: string, amount: number, time: number): World {
  const key = `${new Date(time).toISOString().slice(0, 10)} ${what}`;
  return { ...world, counted: { ...world.counted, [key]: (world.counted[key] ?? 0) + amount } };
}

/** Un contrôle automatique compte comme tout le monde, et une fois de plus à part. */
export function count(world: World, what: string, amount = 1): World {
  const counted = add(world, what, amount, world.now);
  return world.check ? add(counted, `check ${what}`, amount, world.now) : counted;
}

/** Un secret ou une demande de plus ; ceux d'un visiteur comptent aussi dans son pays, et pas ceux d'un contrôle. Chacun prend quatre requêtes que seuls les objets reçoivent. */
export function countCreated(world: World, what: "creations" | "requests"): World {
  const counted = add(count(world, what), "calls", 4, world.now);
  return world.check ? counted : add(counted, `from ${COUNTRY}`, 1, world.now);
}

/** Un morceau de fichier de plus : ses octets, et deux requêtes que seuls les objets reçoivent. */
export const countPart = (world: World, size: number): World => add(count(world, "bytes", countedBytes(size)), "calls", 2, world.now);

/** R2 n'a pas répondu, donc le service non plus : le tableau de bord le compte, selon ce que voulait la page, et sans dire qui elle est. */
export const missed = (world: World, wanted: "create" | "open" | "download", { times }: Around): Outcome[] =>
  times.flatMap((time) => only("503 unavailable", add(world, `failed ${wanted}`, 1, time)));
