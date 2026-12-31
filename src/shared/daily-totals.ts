/**
 * Les totaux d'une journée du service : combien de secrets et de demandes de secret, et depuis quels
 * pays, quel volume, comment les secrets se sont terminés, et ce que des visiteurs n'ont pas pu faire
 * par la faute du service. Des nombres seulement : rien n'y dit quel secret, ni qui l'a envoyé ou lu.
 *
 * Le tableau de bord et le service se mettent en ligne l'un après l'autre : ce qui a été ajouté
 * depuis la première version est facultatif, absent d'une version qui ne le compte pas encore.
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

/**
 * L'en-tête par lequel un contrôle automatique (scripts/live-check.mjs) se déclare quand il crée : ses
 * secrets se comptent alors à part de ceux des visiteurs. Il ne donne aucun droit, et le plafond du
 * jour vaut aussi pour lui : quelqu'un qui le copierait ne cacherait que ses propres secrets.
 */
export const CHECK_HEADER = "Automated-Check";

/** Ce que Cloudflare donne pour pays à une visite qui passe par Tor, et ce qu'on écrit quand il n'en donne aucun. */
export const TOR_COUNTRY = "T1";
export const UNKNOWN_COUNTRY = "XX";

export interface DayTotals {
  /** Secrets dont la création a été acceptée, y compris ceux dont l'envoi n'a pas abouti. */
  readonly creations: number;
  /** Demandes de secret, qui ne sont pas des secrets : la réponse à chacune en est un, compté avec les autres. */
  readonly requests?: number;
  /** Octets chiffrés de fichiers reçus ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
  /** Secrets terminés ce jour-là, quel que soit celui de leur création. */
  readonly endings: Readonly<Record<Ending, number>>;
  /** Ce que des visiteurs n'ont pas pu faire par la faute du service, jusqu'à `limits.countedFailures`. */
  readonly failures?: Failures;
  /**
   * Requêtes reçues, à peu près (`limits.calls`) : une sur 250, tirée au sort, compte pour toutes les autres, et
   * chaque création et chaque morceau de fichier ajoutent d'avance celles que seuls les objets recevront.
   * Absent d'un jour où le service ne les comptait pas ; le jour où il commence, ce qui précède y manque.
   */
  readonly calls?: number;
  /** Ce qui vient des contrôles automatiques dans les nombres ci-dessus. Absent d'une journée commencée avant qu'ils se déclarent. */
  readonly checks?: Activity;
  /**
   * Secrets et demandes des visiteurs, sans les contrôles automatiques, selon le pays de la connexion
   * qui les a créés : deux lettres, `TOR_COUNTRY` ou `UNKNOWN_COUNTRY`. Absent d'un jour où le service
   * ne comptait pas les pays ; le jour où il commence, ce qui précède y manque.
   */
  readonly countries?: Countries;
}

export type Countries = Readonly<Record<string, number>>;

/** Ce qu'on a créé, déposé et terminé, sans les erreurs. */
export type Activity = Readonly<Required<Pick<DayTotals, "creations" | "requests" | "bytes" | "endings">>>;

export interface CountedDay {
  /** Le jour UTC, « 2026-12-23 ». */
  readonly day: string;
  /** Null si rien n'a été compté ce jour-là, ou si le service ne comptait pas encore. */
  readonly totals: DayTotals | null;
}

export const NO_ENDINGS: DayTotals["endings"] = { opened: 0, expired: 0, withdrawn: 0, attempts: 0 };
export const NO_FAILURES: Failures = { create: 0, open: 0, download: 0, other: 0 };
export const NO_ACTIVITY: Activity = { creations: 0, requests: 0, bytes: 0, endings: NO_ENDINGS };

/** Ce que mesure le plafond du jour (`limits.daily.creations`) : une demande de secret y prend la même place qu'un secret. */
export function secretsAndRequests({ creations, requests = 0 }: Pick<DayTotals, "creations" | "requests">): number {
  return creations + requests;
}

/** Tout ce qui a échoué, quoi que le visiteur ait voulu faire. */
export function failedActions(failures: Failures): number {
  return FAILED_ACTIONS.reduce((total, action) => total + failures[action], 0);
}
