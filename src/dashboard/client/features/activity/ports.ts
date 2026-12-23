import type { CountedDay } from "../../../../shared/daily-totals";

/** Où lire les totaux du service. */
export interface TotalsReader {
  /** Les `count` derniers jours UTC, celui en cours compris, du plus ancien au plus récent. */
  read(count: number): Promise<readonly CountedDay[]>;
}
