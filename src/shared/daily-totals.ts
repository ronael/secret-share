/**
 * Les totaux d'une journée du service : combien de secrets, quel volume, comment ils se sont
 * terminés, et ce que des visiteurs n'ont pas pu faire par la faute du service. Des nombres
 * seulement : rien n'y dit quel secret, ni qui l'a envoyé ou lu.
 */
import type { GoneReason } from "./protocol";

/**
 * Comment un secret se termine : ouvert, expiré sans avoir été lu, effacé par la personne qui
 * l'a envoyé, ou détruit après trop d'essais (un lien signalé qu'on efface compte ici aussi).
 */
export const ENDINGS = ["opened", "expired", "withdrawn", "attempts"] as const satisfies readonly GoneReason[];
export type Ending = (typeof ENDINGS)[number];

/**
 * Ce que voulait faire le visiteur quand le service a échoué : donner un secret ou en demander un,
 * l'ouvrir, télécharger son fichier, ou le reste (voir où en est un lien, l'effacer, afficher une page).
 */
export const FAILED_ACTIONS = ["create", "open", "download", "other"] as const;
export type FailedAction = (typeof FAILED_ACTIONS)[number];
export type Failures = Readonly<Record<FailedAction, number>>;

export interface DayTotals {
  /** Créations acceptées, y compris celles qui n'ont pas abouti. */
  readonly creations: number;
  /** Octets chiffrés de fichiers reçus ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
  /** Secrets terminés ce jour-là, quel que soit celui de leur création. */
  readonly endings: Readonly<Record<Ending, number>>;
  /**
   * Ce que des visiteurs n'ont pas pu faire par la faute du service, jusqu'à `limits.countedFailures`.
   * Absent d'une version du service qui ne le compte pas : le tableau de bord et lui se mettent en
   * ligne l'un après l'autre.
   */
  readonly failures?: Failures;
}

export interface CountedDay {
  /** Le jour UTC, « 2026-12-23 ». */
  readonly day: string;
  /** Null si rien n'a été compté ce jour-là, ou si le service ne comptait pas encore. */
  readonly totals: DayTotals | null;
}

export const NO_ENDINGS: DayTotals["endings"] = { opened: 0, expired: 0, withdrawn: 0, attempts: 0 };
export const NO_FAILURES: Failures = { create: 0, open: 0, download: 0, other: 0 };

/** Tout ce qui a échoué, quoi que le visiteur ait voulu faire. */
export function failedActions(failures: Failures): number {
  return FAILED_ACTIONS.reduce((total, action) => total + failures[action], 0);
}
