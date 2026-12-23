/**
 * Contrat HTTP entre la page du tableau de bord et son Worker. Tout y est en JSON ; les erreurs
 * ont la forme de celles du site (src/shared/protocol.ts).
 */
import type { CountedDay } from "../shared/daily-totals";
import type { GoneReason } from "../shared/protocol";

export const dashboardPaths = {
  totals: "/api/totals",
  site: "/api/site",
  neutralize: "/api/neutralize",
} as const;

/** L'API publique de GitHub, que la page interroge elle-même, sans jeton : le dépôt est public. */
export const GITHUB_API = "https://api.github.com";

/** Les `count` derniers jours UTC, aujourd'hui compris (`?days=60`), ou ceux d'avant ce jour-là (`&before=2026-11-24`). */
export function totalsPath(count: number, before?: string): string {
  const path = `${dashboardPaths.totals}?days=${count}`;
  return before === undefined ? path : `${path}&before=${before}`;
}

export interface TotalsResponse {
  /** Du plus ancien au plus récent, et parfois moins que demandé : le service les rend par paquets. */
  readonly days: readonly CountedDay[];
}

/** Ce qu'a répondu la page d'accueil du site ; `status` null si rien n'est arrivé. */
export interface SiteResponse {
  readonly answers: boolean;
  readonly status: number | null;
}

/** L'identifiant seul : la clé d'un lien signalé ne quitte jamais la page. */
export interface NeutralizeRequest {
  readonly id: string;
}

export interface NeutralizeResponse {
  /** Effacé à l'instant, sans avoir été ouvert. */
  readonly erased: boolean;
  /** Sinon, pourquoi il n'est plus là ; null s'il n'y a aucune trace de lui. */
  readonly reason: GoneReason | null;
}
