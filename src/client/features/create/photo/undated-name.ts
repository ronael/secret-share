import { trimEndWhere } from "../../../../shared/trim-end";
import { splitFileName } from "../../../design-system/file-name";

/** « 20261224 ». */
const COMPACT = /(?<!\d)(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])/g;
/** « 2026-12-24 » ; dans l'autre sens, « 24-12-2026 », « 12-24-26 ». */
const YEAR_FIRST = /(?<!\d)\d{4}([-_.])[01]\d\1[0-3]\d(?!\d)/g;
const YEAR_LAST = /(?<!\d)[0-3]?\d([-_.])[0-3]?\d\1(?:\d\d){1,2}(?!\d)/g;

/** L'heure qui suit, telle que l'écrivent les appareils et les ordinateurs, chacun dans sa langue. */
const TIMES: readonly RegExp[] = [
  // « 184207 », « _184207123 ».
  /^[-_.\sT]?\d\d[0-5]\d[0-5]\d(?:\d{3})?(?!\d)/,
  // « -18-42-07-123 », puis « 18.42.07 ».
  /^[-_.\sT]?\d{1,2}([-_.:h ])[0-5]\d\1[0-5]\d[-_.](?:\d{3}|\d\d?(?![:_]\d\d))(?!\d)/,
  /^[-_.\sT]?\d{1,2}([-_.:h ])[0-5]\d\1[0-5]\d(?!\d)/,
  // « à 18.42.07 », « , às 18.42.07 », « kl. 18.42.07 », « a la(s) 18.42 », « 午後6.42.07 ».
  /^[\s,]*(?:-\s)?(?:[\p{L}\p{M}()]{1,5}[-.\s]{0,2}){0,2}\d{1,2}[.:h][0-5]\d(?:[.:][0-5]\d)?(?!\d)/u,
  // « at 18-42-07 ».
  /^\s\p{L}{1,5}\s\d\d-[0-5]\d-[0-5]\d(?!\d)/u,
];
/** « _1842 » : derrière une date en huit chiffres seulement. Ailleurs, quatre chiffres sont peut-être un montant. */
const MINUTES = /^[-_]?\d\d[0-5]\d(?!\d)/;
const DATES: readonly (readonly [RegExp, readonly RegExp[]])[] = [
  [COMPACT, [...TIMES, MINUTES]],
  [YEAR_FIRST, TIMES],
  [YEAR_LAST, TIMES],
];
/** « PM », « p. m. », et ce qu'on écrit en grec ou en arabe. */
const HALF_DAY = /^\s?(?:[ap]\.?\s?m\.?|[πμ]\.\s?μ\.|[صم])(?!\p{L})/iu;
/** Le fuseau horaire : « Z », « +01_00 ». Il dit à peu près où l'on était. */
const ZONE = /^(?:Z|\+\d\d[-_:.]?\d\d|-\d\d[_:.]\d\d)(?![\p{L}\d])/u;
/** WhatsApp numérote ses photos du jour, sans écrire l'heure. */
const DAY_NUMBER = /^-WA\d/;

/** Des millisecondes depuis 1970, comme en écrivent des applications ; et depuis quand les croire. */
const MOMENT = /(?<!\d)\d{13}(?!\d)/g;
const FIRST_MOMENT = Date.UTC(2010, 0);

const isSeparator = (letter: string) => /[-_.,@\s]/.test(letter);

/** Ce qui reste derrière une date et son heure ; null si la date est seule. */
function afterTime(rest: string, times: readonly RegExp[]): string | null {
  if (DAY_NUMBER.test(rest)) return rest;
  const [time] = times.flatMap((form) => form.exec(rest)?.[0] ?? []);
  return time === undefined ? null : rest.slice(time.length).replace(HALF_DAY, "").replace(ZONE, "");
}

/** Devant et derrière ce que l'appareil a écrit tout seul ; null s'il n'a rien écrit. */
function around(base: string): readonly [string, string] | null {
  for (const [form, times] of DATES) {
    for (const { 0: date, index } of base.matchAll(form)) {
      const after = afterTime(base.slice(index + date.length), times);
      if (after !== null) return [base.slice(0, index), after];
    }
  }
  for (const { 0: moment, index } of base.matchAll(MOMENT)) {
    if (Number(moment) >= FIRST_MOMENT && Number(moment) <= Date.now()) return [base.slice(0, index), base.slice(index + moment.length)];
  }
  return null;
}

/**
 * Le nom d'une photo, sans la date et l'heure que l'appareil y répète : les retirer de la photo ne sert à
 * rien si son nom les donne. Une date seule reste : quelqu'un l'a écrite, elle se voit, et elle sert peut-être.
 */
export function undatedName(name: string): string {
  const [front, end] = splitFileName(name);
  // « .07 » n'est pas une extension : c'est la fin d'une heure.
  const [base, extension] = /\p{L}/u.test(end) ? [front, end] : [name, ""];
  let rest = base;
  for (let found = around(rest); found !== null; found = around(rest)) {
    rest = (trimEndWhere(found[0], isSeparator) + found[1]).replace(/^[-_.,@\s]+/, "");
  }
  if (rest === base) return name;
  return (rest === "" ? "photo" : rest) + extension;
}
