/** Mises en forme en français, pour l'affichage seulement ; une espace insécable lie chaque nombre à son unité. */

const sizeFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

const UNITS = ["octets", "Ko", "Mo", "Go"] as const;

/** Taille lisible, en unités de 1000 comme les systèmes d'exploitation : « 2,4 Mo ». */
export function formatSize(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  if (unit === 0) return `${bytes}\u00a0${bytes > 1 ? "octets" : "octet"}`;
  return `${sizeFormat.format(value)}\u00a0${UNITS[unit]}`;
}

export function formatPercent(fraction: number): string {
  return percentFormat.format(Math.min(Math.max(fraction, 0), 1));
}

/** « jeudi 19 décembre à 11:32 » */
export function formatDate(timestamp: number): string {
  return dateFormat.format(new Date(timestamp));
}

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

function dayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Une échéance proche, dite comme on la dirait : « aujourd'hui à 18:05 », « demain à 9:30 », sinon la date. */
export function formatDeadline(timestamp: number, now = Date.now()): string {
  const target = new Date(timestamp);
  const days = Math.round((dayStart(target) - dayStart(new Date(now))) / 86_400_000);
  if (days === 0) return `aujourd'hui à ${timeFormat.format(target)}`;
  if (days === 1) return `demain à ${timeFormat.format(target)}`;
  return formatDate(timestamp);
}

/** « 1 heure », « 24 heures », « 7 jours » */
export function formatDuration(seconds: number): string {
  if (seconds < 3600) {
    const minutes = Math.round(seconds / 60);
    return `${minutes}\u00a0${minutes > 1 ? "minutes" : "minute"}`;
  }
  const hours = seconds / 3600;
  if (hours < 48) return `${hours}\u00a0${hours > 1 ? "heures" : "heure"}`;
  const days = hours / 24;
  return `${days}\u00a0${days > 1 ? "jours" : "jour"}`;
}

const countFormat = new Intl.NumberFormat("fr-FR");

/** Taille exacte en octets, chiffres groupés : « 1 052 octets ». */
export function formatBytes(bytes: number): string {
  return `${countFormat.format(bytes)}\u00a0${bytes > 1 ? "octets" : "octet"}`;
}
