export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Le prochain minuit UTC. Le plafond du jour du service, et le quota de requêtes de
 * Cloudflare, repartent alors de zéro. Ce fichier n'importe rien : Node le lit tel quel.
 */
export function nextUtcDay(now: number): number {
  return Math.floor(now / DAY_MS + 1) * DAY_MS;
}

/** Le jour UTC de cet instant, écrit « 2026-12-23 ». */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Les `count` derniers jours UTC, celui de `now` compris, du plus ancien au plus récent. */
export function lastUtcDays(now: number, count: number): string[] {
  return Array.from({ length: count }, (_, index) => utcDay(now - (count - 1 - index) * DAY_MS));
}
