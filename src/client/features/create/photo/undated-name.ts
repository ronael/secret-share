/**
 * Le nom d'une photo, sans la date et l'heure que l'appareil y répète. Une date suivie d'une heure, c'est lui, ou
 * une application, qui l'a écrite : chacun a sa façon, et sa langue. Une date seule reste : quelqu'un l'a peut-être
 * écrite, elle se voit, et elle sert.
 */
import { cleanFileName } from "../../../../crypto";
import { trimEndWhere } from "../../../../shared/trim-end";
import { splitFileName } from "../../../design-system/file-name";

/** « 20261224 », « 2026_1224 ». */
const COMPACT = /(?<!\d)(?:19|20)\d\d_?(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])/g;
/** « 26-12-24 », « 24.12.26 », « 26. 1. 5 ». Des chiffres deux par deux sont aussi un numéro de téléphone. */
const SHORT_YEAR = /(?<!\d)[0-3]?\d([-_.]|\.\s)[0-3]?\d\1\d\d?(?!\d)/g;
/** « 2026-12-24 », « 2026. 12. 24 », puis « 24-12-2026 », puis « 2026年12月24日 ». */
const NUMERIC = new RegExp(
  [
    String.raw`(?<!\d)\d{4}([-_.]|\.\s)(?:0?[1-9]|1[0-2])\1(?:0?[1-9]|[12]\d|3[01])(?!\d)`,
    String.raw`(?<!\d)[0-3]?\d([-_.]|\.\s)[0-3]?\d\2\d{4}(?!\d)`,
    String.raw`(?<!\d)\d{4}[年년]\s?[01]?\d[月월]\s?[0-3]?\d[日일]`,
  ].join("|"),
  "g",
);
/** « 24 déc. 2026 », « 24 de diciembre de 2026 », « 24Dec2026 », puis « Dec 24, 2026 ». Le mois est un mot quelconque, faute de les connaître dans toutes les langues. */
const lettered = (year: string): readonly RegExp[] => [
  new RegExp(String.raw`(?<!\d)[0-3]?\d\.?([-_+\s]?)(?:de\s)?\p{L}[\p{L}\p{M}.]+\1(?:de\s)?${year}(?!\d)`, "gu"),
  new RegExp(String.raw`(?<!\p{L})\p{L}[\p{L}\p{M}.]+([-_+\s])[0-3]?\d,?\1${year}(?!\d)`, "gu"),
];
/** « 2026-Dec-24 ». « 2026 ticket 2 » en a l'air aussi. */
const YEAR_FIRST = /(?<!\d)\d{4}\.?([-_+\s])\p{L}[\p{L}\p{M}.]+\1[0-3]?\d(?!\d)/gu;

/** Entre la date et l'heure : des espaces, ou ce qu'un site a mis à leur place, et deux mots courts au plus. */
const WORDS = String.raw`[-_+.,@\s]{0,4}(?:[\p{L}\p{M}()]{1,5}[-_+.,\s]{0,3}){0,2}`;
/** « à », dans chaque langue où macOS nomme les captures et les photos. Un autre mot annoncerait peut-être un prix. */
const AT = String.raw`[-_+.,\s]{0,3}(?:(?:(?:a|de)\s)?(?:at|à|às|l[ae]s?|la\(s\)|alle|kl|klo|kello|um|om|ob|[ouvов]|lúc|pukul|pada|ב|في|को(?:\s(?:सुबह|दोपहर|शाम|रात))?)[-_+.\s]{1,2}|(?:เวลา|[上下]午|午[前後]|오[전후])\s?)`;
/** « PM », « p. m. », et ce qu'on écrit en malais, en grec ou en arabe. */
const HALF = String.raw`[-_+\s]?(?:[ap]\.?\s?m\.?|pt?g|[πμ]\.?\s?μ\.?|[صم])(?!\p{L})`;
const behind = (time: string) => new RegExp(`^${time}`, "iu");
/** « 24 » est un jour. */
const HOUR = String.raw`(?:[01]?\d|2[0-3])`;
const FULL_HOUR = String.raw`(?:[01]\d|2[0-3])`;

/** L'heure qui suit. Des secondes, « h », « · », « PM », ou le mot « à » : aucune de ces formes n'est un prix. */
const SURE: readonly RegExp[] = [
  // « 184207 », « _184207123 », « _18420712 ».
  /^[-_+.,@\sT]{0,2}[0-2]\d[0-5]\d[0-5]\d(?:\d{2,3})?(?!\d)/,
  // « 18.42.07 », « -18-42-07-123 », « , 18 42 07 », « _at_18.42.07 », « 午後6.42.07 ». Mais « 06 12 34 56 78 » est un numéro de téléphone.
  behind(String.raw`${WORDS}${HOUR}([-_.:·h\s])[0-5]\d\1[0-5]\d(?:[-_.](?:\d{3}|\d\d?(?![:_]\d\d)))?(?!\d|\1\d\d(?![:_]\d\d))`),
  // « 18h42 », « 18:42 », « 18·42 », « 18h42m07s123 », « 18 h 42 min 07 s ».
  behind(String.raw`${WORDS}${HOUR}(?:\s?h\s?|[:·])[0-5]\d(?:\s?m(?:in)?(?:\s?[0-5]\d\s?s(?:\d{3})?)?)?(?!\d)`),
  // « 6.42 PM », « 913 AM », puis « à 18.42 », « a la(s) 18.42 », « 午後6.42 ».
  behind(String.raw`${WORDS}${HOUR}[-_.:\s]?[0-5]\d(?=${HALF})`),
  behind(String.raw`${AT}${HOUR}[-_.][0-5]\d(?!\d)`),
];
/** Ce qu'un logiciel ajoute au bout d'un nom : un numéro, une page, « copie ». */
const ADDED = String.raw`(?:[-_+~\s]{1,3}(?:page[-_\s]?|#)?\d{1,4}|[-_+\s]{0,3}\(\d{1,3}\)|[-_+\s]{1,3}[ck][oó]p[iy]\p{L}*)*$`;
/** « 18.42 » est peut-être un prix. C'est une heure s'il ferme le nom, ou dans une phrase de Photo Booth : en hongrois, en japonais, en chinois. */
const CLOSING: readonly RegExp[] = [
  behind(String.raw`[-_+,\s]{1,3}${FULL_HOUR}\.[0-5]\d(?=[)）]?${ADDED})`),
  behind(String.raw`\.\s${HOUR}\.[0-5]\d(?=${ADDED})`),
  behind(String.raw`\s\d\.[0-5]\d(?=）${ADDED})`),
  /^(?:\.\snapon)?\s[0-2]?\d\.[0-5]\d(?=拍摄|\sidőpontban)/,
];
/** « 24 Dec 26 18·42·07 » : personne n'écrit un nombre ainsi. L'année peut alors n'avoir que deux chiffres, même derrière un mois en lettres. */
const DOTTED = behind(String.raw`${WORDS}${HOUR}·[0-5]\d(?:·[0-5]\d)?(?!\d)`);
/** « _18427_www.exemple.fr » : une capture d'Edge, qui ne complète pas ses nombres, puis l'adresse du site. */
const EDGE = /^_\d{3,6}(?=_(?:[\p{L}\d-]+\.)+\p{L}{2,}$)/u;
/** « _18-42 », « 18_42 » : derrière une date dont l'année est entière, et devant rien qui en fasse une autre date. */
const APART = behind(String.raw`[-_+,\s]{1,2}${FULL_HOUR}[-_][0-5]\d(?!\d|[-_]\d\d)`);
/** « _1842 » : derrière une date en huit chiffres seulement. Ailleurs, quatre chiffres sont peut-être un montant. */
const TOGETHER = /^[-_T]?[0-2]\d[0-5]\d(?!\d|[.,]\d)/;

type Form = readonly [date: RegExp, times: readonly RegExp[]];
/** Les dates sûres : celles dont l'année est entière, et tout en chiffres. */
const PLAIN: readonly Form[] = [
  [COMPACT, [...SURE, ...CLOSING, APART, TOGETHER]],
  [NUMERIC, [...SURE, ...CLOSING, APART, EDGE]],
];
const OTHERS: readonly Form[] = [
  [SHORT_YEAR, [...SURE, ...CLOSING]],
  ...lettered(String.raw`\d{4}`).map((form) => [form, [...SURE, ...CLOSING, APART]] as const),
  ...lettered(String.raw`\d\d`).map((form) => [form, [DOTTED]] as const),
  [YEAR_FIRST, SURE],
];
/** Une date et son heure d'un seul tenant : trop de chiffres justes à la fois pour être autre chose. */
const STAMPS: readonly RegExp[] = [
  // « 20261224184207 », collé derrière un numéro, ou devant : des scanners l'écrivent ainsi.
  /(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])[0-5]\d[0-5]\d/g,
  // Derrière le nom de l'application, ce n'est pas un prix, même si quelqu'un a écrit « recto » ensuite.
  /(?<=CamScanner[-_\s])[0-3]\d([-_.])[0-3]\d\1\d{4}[-_\s][0-2]\d[-_.][0-5]\d(?!\d)/g,
  // « 261224_184207 », puis « 12-24-18.42.07 ».
  /(?<!\d)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])_(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?!\d)/g,
  /(?<!\d)(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])-(?:[01]\d|2[0-3])\.[0-5]\d\.[0-5]\d(?!\d)/g,
];

const HALF_DAY = behind(HALF);
/** Le fuseau horaire : « Z », « +01_00 », puis « GMT+0100 (heure normale d’Europe centrale) ». Il dit à peu près où l'on était. */
const OFFSET = /^(?:Z|\s?\+\d\d[-_:.]?\d\d|-\d\d[_:.]\d\d)(?![\p{L}\d])/u;
const NAMED_ZONE = /^[-_\s]?(?:GMT|UTC)(?:[-+][\d_:.]{1,5})?(?:\s\([^()]+\))?(?![\p{L}\d])/u;
/** WhatsApp numérote ses photos du jour, sans écrire l'heure. */
const DAY_NUMBER = /^-WA\d/;
/** « 20260101-20261231 » : d'un jour à l'autre. */
const NEXT_DATE = new RegExp(String.raw`^[-_+.,@\s]{0,3}(?:${COMPACT.source}(?!\d)|${NUMERIC.source})`);

/** Des millisecondes depuis 1970, comme en écrivent des applications ; et depuis quand les croire. À côté d'une espace, c'est un numéro que quelqu'un a noté. */
const MOMENT = /(?<![\d\s+])\d{13}(?!\d|\s\p{L})/gu;
const FIRST_MOMENT = Date.UTC(2010, 0);

const isSeparator = (letter: string) => /[-–—_.,@+\s]/.test(letter);

/** « %C3%A0 » : « à », codé par un site. Un pour cent qui n'en code pas reste ce qu'il est. */
function decoded(codes: string): string {
  try {
    return decodeURIComponent(codes);
  } catch {
    return codes;
  }
}

/** Le nom comme on le lit : ses espaces et ses accents, sans marques invisibles, et nos chiffres à la place des arabes ou des persans. */
function legible(name: string): string {
  const letters = name.replace(/%20|(?:%[89a-f][\da-f])+/gi, decoded);
  return cleanFileName(letters).normalize("NFC").replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 0xf));
}

/** Ce qui reste derrière une date et son heure ; null si la date est seule. */
function afterTime(rest: string, times: readonly RegExp[]): string | null {
  if (DAY_NUMBER.test(rest)) return rest;
  if (NEXT_DATE.test(rest)) return null;
  const [time] = times.flatMap((form) => form.exec(rest)?.[0] ?? []);
  return time === undefined ? null : rest.slice(time.length).replace(HALF_DAY, "").replace(OFFSET, "").replace(NAMED_ZONE, "");
}

/** Devant et derrière ce que l'appareil a écrit tout seul ; null s'il n'a rien écrit. */
function around(base: string): readonly [string, string] | null {
  // Une date en chiffres se suffit : dans « Lot 12 2026-12-24 », l'année n'est pas celle d'un 12 « Lot », à 12 h 24.
  const words = base.replace(NUMERIC, (date) => "#".repeat(date.length));
  for (const [text, forms] of [[base, PLAIN], [words, OTHERS]] as const) {
    for (const [form, times] of forms) {
      for (const { 0: date, index } of text.matchAll(form)) {
        const after = afterTime(base.slice(index + date.length), times);
        if (after !== null) return [base.slice(0, index), after];
      }
    }
  }
  const [stamp] = STAMPS.flatMap((form) => [...base.matchAll(form)]);
  const moment = stamp ?? [...base.matchAll(MOMENT)].find(([digits]) => Number(digits) >= FIRST_MOMENT && Number(digits) <= Date.now());
  return moment === undefined ? null : [base.slice(0, moment.index), base.slice(moment.index + moment[0].length)];
}

export function undatedName(name: string): string {
  const readable = legible(name);
  const [front, end] = splitFileName(readable);
  // « .07 » ou « .07 PM » n'est pas une extension : c'est la fin d'une heure.
  const [base, extension] = /\p{L}/u.test(end) && !/\s/.test(end) ? [front, end] : [readable, ""];
  let rest = base;
  for (let found = around(rest); found !== null; found = around(rest)) {
    // Des parenthèses vides ne servent plus à rien.
    rest = (trimEndWhere(found[0], isSeparator) + found[1]).replace(/\s?[(（][)）]/, "").replace(/^[-–—_.,@+\s]+/, "");
  }
  if (rest === base) return name;
  return (rest === "" ? "photo" : rest) + extension;
}
