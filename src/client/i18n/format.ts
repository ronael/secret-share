import type { Locale } from "./locale";

/**
 * Nombres, tailles, dates et durées, écrits dans la langue de la page. Pour
 * l'affichage seulement ; une espace insécable lie chaque nombre à son unité.
 */
export interface Format {
  /** Taille lisible, en unités de 1000 comme les systèmes d'exploitation : « 2,4 Mo », « 2.4 MB ». */
  size(bytes: number): string;
  /** Taille exacte, chiffres groupés : « 1 052 octets », « 1,052 bytes ». */
  bytes(bytes: number): string;
  /** Longueur d'un texte : « 1 052 caractères », « 1,052 characters ». */
  characters(count: number): string;
  percent(fraction: number): string;
  /** « samedi 19 décembre à 11:32 », « Saturday, December 19 at 11:32 AM ». */
  date(timestamp: number): string;
  /** Une échéance proche, dite comme on la dirait : « demain à 09:30 », sinon la date. */
  deadline(timestamp: number, now?: number): string;
  /** La même, avec une date abrégée, là où la place manque : « sam. 26 déc., 20:19 ». */
  shortDeadline(timestamp: number, now?: number): string;
  /** L'heure seule, quand le jour va de soi : « 09:30 », « 9:30 AM ». */
  time(timestamp: number): string;
  /** Un jour, année comprise, pour ce qu'on relira plus tard : « 19 décembre 2026 ». */
  fullDate(timestamp: number): string;
  /** « 1 heure », « 24 heures », « 7 jours ». */
  duration(seconds: number): string;
  /** La même, en abrégé, là où la place manque : « 1 h », « 24 h », « 7 j ». */
  shortDuration(seconds: number): string;
  /** Une liste, dite comme dans une phrase : « Send, Cryptgeon et PrivSend ». */
  list(items: readonly string[]): string;
}

interface Words {
  units: readonly [string, string, string];
  byte: (count: number) => string;
  character: (count: number) => string;
  today: (time: string) => string;
  tomorrow: (time: string) => string;
  minutes: (count: number) => string;
  hours: (count: number) => string;
  days: (count: number) => string;
  /** Minutes, heures et jours, en abrégé. */
  short: readonly [string, string, string];
}

const plural = (one: string, many: string) => (count: number) => (count > 1 ? many : one);

const WORDS: Record<Locale, Words> = {
  fr: {
    units: ["Ko", "Mo", "Go"],
    byte: plural("octet", "octets"),
    character: plural("caractère", "caractères"),
    today: (time) => `aujourd'hui à ${time}`,
    tomorrow: (time) => `demain à ${time}`,
    minutes: plural("minute", "minutes"),
    hours: plural("heure", "heures"),
    days: plural("jour", "jours"),
    short: ["min", "h", "j"],
  },
  en: {
    units: ["KB", "MB", "GB"],
    // En anglais, 0 aussi prend le pluriel.
    byte: (count) => (count === 1 ? "byte" : "bytes"),
    character: (count) => (count === 1 ? "character" : "characters"),
    today: (time) => `today at ${time}`,
    tomorrow: (time) => `tomorrow at ${time}`,
    minutes: (count) => (count === 1 ? "minute" : "minutes"),
    hours: (count) => (count === 1 ? "hour" : "hours"),
    days: (count) => (count === 1 ? "day" : "days"),
    short: ["min", "h", "d"],
  },
};

/** Une durée dans l'unité qui la dit le plus simplement : jusqu'à 48 heures, en heures. */
function measure(seconds: number): { value: number; unit: "minutes" | "hours" | "days" } {
  if (seconds < 3600) return { value: Math.round(seconds / 60), unit: "minutes" };
  const hours = seconds / 3600;
  return hours < 48 ? { value: hours, unit: "hours" } : { value: hours / 24, unit: "days" };
}

function dayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** L'heure s'écrit sur deux chiffres (« 09:30 »), sauf là où elle va de 1 à 12 (« 9:30 AM »). */
export function hourStyle(tag: string): "numeric" | "2-digit" {
  return new Intl.DateTimeFormat(tag, { hour: "numeric" }).resolvedOptions().hour12 === true ? "numeric" : "2-digit";
}

/** `tag` : la variante régionale (fr-FR, en-US…), pour l'ordre et la forme des dates. */
export function createFormat(locale: Locale, tag: string): Format {
  const words = WORDS[locale];
  const decimal = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
  const count = new Intl.NumberFormat(tag);
  const percent = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 });
  const hour = hourStyle(tag);
  const date = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", hour, minute: "2-digit" });
  const shortDate = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", hour, minute: "2-digit" });
  const time = new Intl.DateTimeFormat(tag, { hour, minute: "2-digit" });
  const fullDate = new Intl.DateTimeFormat(tag, { dateStyle: "long" });
  const list = new Intl.ListFormat(tag);
  const bytes = (value: number) => `${count.format(value)}\u00a0${words.byte(value)}`;
  const near = (timestamp: number, now: number, further: Intl.DateTimeFormat) => {
    const target = new Date(timestamp);
    const days = Math.round((dayStart(target) - dayStart(new Date(now))) / 86_400_000);
    if (days === 0) return words.today(time.format(target));
    if (days === 1) return words.tomorrow(time.format(target));
    return further.format(target);
  };

  return {
    size(value) {
      if (value < 1000) return bytes(value);
      let scaled = value / 1000;
      let unit = 0;
      while (scaled >= 1000 && unit < words.units.length - 1) {
        scaled /= 1000;
        unit += 1;
      }
      return `${decimal.format(scaled)}\u00a0${words.units[unit]}`;
    },
    bytes,
    characters: (value) => `${count.format(value)}\u00a0${words.character(value)}`,
    percent: (fraction) => percent.format(Math.min(Math.max(fraction, 0), 1)),
    date: (timestamp) => date.format(new Date(timestamp)),
    deadline: (timestamp, now = Date.now()) => near(timestamp, now, date),
    shortDeadline: (timestamp, now = Date.now()) => near(timestamp, now, shortDate),
    time: (timestamp) => time.format(timestamp),
    fullDate: (timestamp) => fullDate.format(timestamp),
    duration(seconds) {
      const { value, unit } = measure(seconds);
      return `${decimal.format(value)}\u00a0${words[unit](value)}`;
    },
    shortDuration(seconds) {
      const { value, unit } = measure(seconds);
      return `${decimal.format(value)}\u00a0${words.short[["minutes", "hours", "days"].indexOf(unit)] ?? ""}`;
    },
    list: (items) => list.format(items),
  };
}
