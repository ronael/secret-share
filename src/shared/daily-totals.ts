/**
 * Les totaux d'une journée du service : combien de secrets, quel volume, et comment ils se sont
 * terminés. Des nombres seulement : rien n'y dit quel secret, ni qui l'a envoyé ou lu.
 */
import type { GoneReason } from "./protocol";

/**
 * Comment un secret se termine : ouvert, expiré sans avoir été lu, effacé par la personne qui
 * l'a envoyé, ou détruit après trop d'essais (un lien signalé qu'on efface compte ici aussi).
 */
export const ENDINGS = ["opened", "expired", "withdrawn", "attempts"] as const satisfies readonly GoneReason[];
export type Ending = (typeof ENDINGS)[number];

export interface DayTotals {
  /** Créations acceptées, y compris celles qui n'ont pas abouti. */
  readonly creations: number;
  /** Octets chiffrés de fichiers reçus ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
  /** Secrets terminés ce jour-là, quel que soit celui de leur création. */
  readonly endings: Readonly<Record<Ending, number>>;
}

export interface CountedDay {
  /** Le jour UTC, « 2026-12-23 ». */
  readonly day: string;
  /** Null si rien n'a été compté ce jour-là, ou si le service ne comptait pas encore. */
  readonly totals: DayTotals | null;
}

export const NO_ENDINGS: DayTotals["endings"] = { opened: 0, expired: 0, withdrawn: 0, attempts: 0 };
