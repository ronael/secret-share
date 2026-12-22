const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Le prochain minuit UTC. Le plafond du jour du service, et le quota de requêtes de
 * Cloudflare, repartent alors de zéro. Ce fichier n'importe rien : Node le lit tel quel.
 */
export function nextUtcDay(now: number): number {
  return Math.floor(now / DAY_MS + 1) * DAY_MS;
}
