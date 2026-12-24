import { createFormat, hourStyle, type Format } from "../../../client/i18n/format";
import type { Locale } from "../../../client/i18n/locale";

/** Les mises en forme du site, et celles qu'un tableau de chiffres demande en plus. */
export interface BoardFormat extends Format {
  /** Une taille en trois chiffres au plus : « 470 Mo », « 12,4 Mo ». */
  size(bytes: number): string;
  /** « 1 204 », « 1,204 ». */
  count(value: number): string;
  /** Une part : « 12 % », ou « < 1 % » quand l'arrondi donnerait zéro à ce qui n'est pas rien. */
  percent(share: number): string;
  /** Une évolution, toujours signée : « +12 % », « −4 % ». En deçà d'un demi pour cent : « stable ». */
  change(ratio: number): string;
  /** « 8 créations, 3 ouvertures et 1 téléchargement ». */
  list(parts: readonly string[]): string;
  /** Le nom d'un pays, d'après ses deux lettres : « FR » donne « France ». */
  country(code: string): string;
  /** « 11:42 ». */
  time(timestamp: number): string;
  /** Un instant passé, dit comme on le dirait : « aujourd'hui à 08:20 », « hier à 08:20 », sinon la date. */
  moment(timestamp: number, now?: number): string;
  /** Le jour d'un instant, à l'heure d'ici : « 23 déc. ». */
  shortDate(timestamp: number): string;
  /** Un jour UTC écrit « 2026-12-23 », en entier : « mercredi 23 décembre ». */
  day(day: string): string;
  /** Le même, sous l'une des sept barres d'une semaine : « mer. ». */
  weekday(day: string): string;
  /** Le même, quand les barres sont nombreuses : « 23 déc. ». */
  shortDay(day: string): string;
}

const WORDS: Record<Locale, { today: (time: string) => string; yesterday: (time: string) => string; steady: string }> = {
  fr: { today: (time) => `aujourd'hui à ${time}`, yesterday: (time) => `hier à ${time}`, steady: "stable" },
  en: { today: (time) => `today at ${time}`, yesterday: (time) => `yesterday at ${time}`, steady: "steady" },
};

/** En deçà, un pourcentage entier s'arrondit à zéro. */
const HALF_PERCENT = 0.005;

function dayStart(timestamp: number): number {
  return new Date(timestamp).setHours(0, 0, 0, 0);
}

/** `tag` : la variante régionale, comme pour le site. */
export function createBoardFormat(locale: Locale, tag: string): BoardFormat {
  const format = createFormat(locale, tag);
  const count = new Intl.NumberFormat(tag);
  const change = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" });
  const list = new Intl.ListFormat(tag);
  const countries = new Intl.DisplayNames(tag, { type: "region" });
  const time = new Intl.DateTimeFormat(tag, { hour: hourStyle(tag), minute: "2-digit" });
  const shortDate = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short" });
  // Un jour UTC reste ce jour-là, où que soit la personne qui lit.
  const utc = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(tag, { ...options, timeZone: "UTC" });
    return (day: string) => formatter.format(new Date(day));
  };
  return {
    ...format,
    size: (bytes) => format.size(Number(bytes.toPrecision(3))),
    count: (value) => count.format(value),
    percent: (share) => (share > 0 && share < HALF_PERCENT ? `<\u00a0${format.percent(0.01)}` : format.percent(share)),
    change: (ratio) => (Math.abs(ratio) < HALF_PERCENT ? WORDS[locale].steady : change.format(ratio)),
    list: (parts) => list.format(parts),
    country: (code) => countries.of(code) ?? code,
    time: (timestamp) => time.format(timestamp),
    moment(timestamp, now = Date.now()) {
      const days = Math.round((dayStart(now) - dayStart(timestamp)) / 86_400_000);
      if (days === 0) return WORDS[locale].today(time.format(timestamp));
      if (days === 1) return WORDS[locale].yesterday(time.format(timestamp));
      return format.date(timestamp);
    },
    shortDate: (timestamp) => shortDate.format(timestamp),
    day: utc({ weekday: "long", day: "numeric", month: "long" }),
    weekday: utc({ weekday: "short" }),
    shortDay: utc({ day: "numeric", month: "short" }),
  };
}
