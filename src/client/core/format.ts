/** Mises en forme en français, pour l'affichage seulement. */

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
  if (unit === 0) return `${bytes} ${bytes > 1 ? "octets" : "octet"}`;
  return `${sizeFormat.format(value)} ${UNITS[unit]}`;
}

export function formatPercent(fraction: number): string {
  return percentFormat.format(Math.min(Math.max(fraction, 0), 1));
}

/** « jeudi 19 décembre à 11:32 » */
export function formatDate(timestamp: number): string {
  return dateFormat.format(new Date(timestamp));
}

/** « 1 heure », « 24 heures », « 7 jours » */
export function formatDuration(seconds: number): string {
  const hours = seconds / 3600;
  if (hours < 48) return `${hours} ${hours > 1 ? "heures" : "heure"}`;
  const days = hours / 24;
  return `${days} ${days > 1 ? "jours" : "jour"}`;
}
