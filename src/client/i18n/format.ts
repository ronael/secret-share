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
  percent(fraction: number): string;
  /** « jeudi 19 décembre à 11:32 », « Thursday 19 December at 11:32 ». */
  date(timestamp: number): string;
  /** Une échéance proche, dite comme on la dirait : « demain à 9:30 », sinon la date. */
  deadline(timestamp: number, now?: number): string;
  /** « 1 heure », « 24 heures », « 7 jours ». */
  duration(seconds: number): string;
}

interface Words {
  units: readonly [string, string, string];
  byte: (count: number) => string;
  today: (time: string) => string;
  tomorrow: (time: string) => string;
  minutes: (count: number) => string;
  hours: (count: number) => string;
  days: (count: number) => string;
}

const plural = (one: string, many: string) => (count: number) => (count > 1 ? many : one);

const WORDS: Record<Locale, Words> = {
  fr: {
    units: ["Ko", "Mo", "Go"],
    byte: plural("octet", "octets"),
    today: (time) => `aujourd'hui à ${time}`,
    tomorrow: (time) => `demain à ${time}`,
    minutes: plural("minute", "minutes"),
    hours: plural("heure", "heures"),
    days: plural("jour", "jours"),
  },
  en: {
    units: ["KB", "MB", "GB"],
    // En anglais, 0 aussi prend le pluriel.
    byte: (count) => (count === 1 ? "byte" : "bytes"),
    today: (time) => `today at ${time}`,
    tomorrow: (time) => `tomorrow at ${time}`,
    minutes: (count) => (count === 1 ? "minute" : "minutes"),
    hours: (count) => (count === 1 ? "hour" : "hours"),
    days: (count) => (count === 1 ? "day" : "days"),
  },
};

function dayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** `tag` : la variante régionale (fr-FR, en-US…), pour l'ordre et la forme des dates. */
export function createFormat(locale: Locale, tag: string): Format {
  const words = WORDS[locale];
  const decimal = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
  const count = new Intl.NumberFormat(tag);
  const percent = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const time = new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit" });
  const bytes = (value: number) => `${count.format(value)}\u00a0${words.byte(value)}`;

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
    percent: (fraction) => percent.format(Math.min(Math.max(fraction, 0), 1)),
    date: (timestamp) => date.format(new Date(timestamp)),
    deadline(timestamp, now = Date.now()) {
      const target = new Date(timestamp);
      const days = Math.round((dayStart(target) - dayStart(new Date(now))) / 86_400_000);
      if (days === 0) return words.today(time.format(target));
      if (days === 1) return words.tomorrow(time.format(target));
      return date.format(target);
    },
    duration(seconds) {
      if (seconds < 3600) {
        const minutes = Math.round(seconds / 60);
        return `${count.format(minutes)}\u00a0${words.minutes(minutes)}`;
      }
      const hours = seconds / 3600;
      if (hours < 48) return `${decimal.format(hours)}\u00a0${words.hours(hours)}`;
      const days = hours / 24;
      return `${decimal.format(days)}\u00a0${words.days(days)}`;
    },
  };
}
