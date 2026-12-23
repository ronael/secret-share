/**
 * Ce que sait le modèle, et de quoi écrire ses règles. Une adresse abrite un secret ou une
 * demande ; une règle dit ce que le service répond à une action, et ce que devient l'adresse.
 *
 * Seuls les réglages viennent du projet. Les règles, elles, sont écrites sans regarder le code du
 * Worker : une erreur recopiée des deux côtés passerait inaperçue.
 */
import { projectConfig } from "../../../src/project/config/index";
import { ENCRYPTED_RECORD_BYTES, PART_BYTES } from "../../../src/shared/layout";

export const { limits } = projectConfig;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const LIFETIMES = { "1h": HOUR, "1d": DAY, "7d": 7 * DAY } as const;

/** Trois pages différentes, chacune avec son jeton de lecture. */
export type Page = "A" | "B" | "C";
type Token = "" | " wrong";

/** « file2 » : un fichier en deux morceaux. « unfollowed » : créé sans jeton de suivi. */
export type Creation = `create ${"text" | "file" | "file2"} ${keyof typeof LIFETIMES}${"" | " unfollowed"}` | "create request";

/** Une action, dans des mots qui se relisent et se rejouent : une suite d'actions est une liste de ces textes. */
export type Action =
  | Creation
  // Un secret, depuis la page de l'expéditeur puis celle du destinataire.
  | `part ${1 | 2}${"" | " short"}`
  | "complete"
  | "status"
  | `open ${Page}${Token}`
  | `download ${Page}`
  | `received ${Page}`
  | `withdraw${Token}`
  // Une demande de secret.
  | "look"
  | `answer ${1 | 2}${Token}`
  | `collect${Token}`
  | `cancel${Token}`
  // Le tableau de bord, l'alarme de l'objet, un plantage, et le temps qui passe, en millisecondes.
  | "neutralize"
  | "ring"
  | "crash"
  | `clock ${number}`
  // Le sort des prochains appels à R2 : voir bucket.ts.
  | `r2 ${string}`;

type Box =
  | { readonly is: "nothing" }
  /** L'objet a planté pendant la création : personne n'a reçu de lien, l'alarme fera le ménage. */
  | { readonly is: "creating"; readonly until: number }
  | {
      readonly is: "sending";
      readonly until: number;
      readonly sends: number;
      /** « doubtful » : R2 a gardé une autre version que celle que l'objet connaît. */
      readonly parts: readonly ("missing" | "stored" | "doubtful")[];
      /** R2 a assemblé le fichier, mais sa réponse s'est perdue. */
      readonly assembled: boolean;
    }
  | { readonly is: "sealed"; readonly until: number; readonly tries: number }
  | { readonly is: "opened"; readonly until: number; readonly by: string }
  /** `missedBy` : la page qui l'avait ouvert, si elle n'a pas confirmé à temps. `erased` faux : R2 n'a pas répondu, le contenu reste à effacer. */
  | { readonly is: "gone"; readonly until: number; readonly why: string; readonly missedBy: string | null; readonly erased: boolean }
  | { readonly is: "waiting"; readonly until: number }
  | { readonly is: "answered"; readonly until: number; readonly answer: string }
  | { readonly is: "closed"; readonly until: number; readonly why: string };

export interface World {
  readonly now: number;
  readonly creation: Creation;
  readonly box: Box;
  /** Ce que doit dire le compteur de chaque jour, par exemple « 2035-06-10 opened » : 1. */
  readonly counted: Readonly<Record<string, number>>;
}

/** Ce qui s'est passé autour d'une action, et qui permet d'autres réponses que la réponse ordinaire. */
export interface Around {
  /** Un appel à R2 a échoué. */
  readonly broken: boolean;
  /** L'objet a planté. */
  readonly crashed: boolean;
  /** Les autres actions en cours. */
  readonly beside: readonly string[];
  /** Les heures qu'il a été pendant ce temps : une échéance peut se compter depuis chacune. */
  readonly times: readonly number[];
}

/** Une issue permise : la réponse, et ce que devient l'adresse. */
export type Outcome = readonly [reply: string, world: World];
export type Rule = (world: World, around: Around, ...words: string[]) => Outcome[];

export const UNAVAILABLE = "503 unavailable";
export const GONE = "404 gone";

export const only = (reply: string, world: World): Outcome[] => [[reply, world]];
export const each = (reply: string, worlds: readonly World[]): Outcome[] => worlds.map((world) => [reply, world]);
/** Ces issues-là, seulement si l'une de ces actions était en cours. */
export const amid = ({ beside }: Around, verbs: string, permitted: () => Outcome[]): Outcome[] =>
  beside.some((verb) => verbs.split(" ").includes(verb)) ? permitted() : [];

export const become = (world: World, box: Box): World => ({ ...world, box });
export const isLate = ({ box, now }: World): boolean => "until" in box && now >= box.until;
/** Le minuit UTC qui suit les trente jours où l'on sait encore pourquoi quelque chose n'est plus là. */
export const forgottenAt = (now: number): number => Math.ceil((now + limits.tombstoneSeconds * 1000) / DAY) * DAY;

export const isFile = (creation: Creation): boolean => creation.startsWith("create file");
export const partSizes = (creation: Creation): readonly number[] =>
  creation.startsWith("create file2") ? [PART_BYTES, ENCRYPTED_RECORD_BYTES] : [ENCRYPTED_RECORD_BYTES];
export const fileSize = (creation: Creation): number => partSizes(creation).reduce((total, size) => total + size, 0);
export const lifetime = (creation: Creation): number => LIFETIMES[creation.split(" ")[2] as keyof typeof LIFETIMES];

export function count(world: World, what: string, amount = 1, time = world.now): World {
  const key = `${new Date(time).toISOString().slice(0, 10)} ${what}`;
  return { ...world, counted: { ...world.counted, [key]: (world.counted[key] ?? 0) + amount } };
}

/** Le service n'a pas pu répondre à temps ou du tout : le tableau de bord le compte, selon ce que voulait la page. */
export const missed = (world: World, wanted: "create" | "open" | "download" | "other", { times }: Around): Outcome[] =>
  times.flatMap((time) => only(UNAVAILABLE, count(world, `failed ${wanted}`, 1, time)));
