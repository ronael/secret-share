/** Ce qui reste d'un secret ou d'une demande qui n'est plus là, et pour combien de temps. */
import { projectConfig } from "../project/config/index";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Terme d'une pierre tombale, arrondi au minuit UTC suivant : elle ne dit que le
 * jour où le secret a été détruit, pas l'heure.
 */
export function tombstoneDeadline(now: number): number {
  return Math.ceil((now + projectConfig.limits.tombstoneSeconds * 1000) / DAY_MS) * DAY_MS;
}
