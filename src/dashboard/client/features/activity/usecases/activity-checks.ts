/** Ce que les chiffres du service signalent d'eux-mêmes : des erreurs, un plafond proche, une journée qui sort de l'ordinaire. */
import { dashboardConfig, projectConfig } from "../../../../../project/config/index";
import { type DayTotals, failedActions, type Failures, secretsAndRequests } from "../../../../../shared/daily-totals";
import type { Unanswered } from "../../../core/check";
import { type Day, NOTHING } from "./history";

/** Les plafonds du jour. Le dernier est celui de l'offre de Cloudflare : toutes les requêtes que reçoit le service. */
const BUDGETS = ["creations", "bytes", "calls"] as const;
export type Budget = (typeof BUDGETS)[number];
export type When = "today" | "yesterday";

export type ActivityCheck =
  | Unanswered<"failures" | "budget" | "usage">
  | { readonly name: "failures"; readonly state: "fine" }
  /** Le service en ligne ne compte pas encore ses erreurs. */
  | { readonly name: "failures"; readonly state: "later" }
  | { readonly name: "failures"; readonly state: "notice" | "problem"; readonly failures: Failures; readonly when: When }
  /** `share` : la part du plafond le plus entamé. */
  | { readonly name: "budget"; readonly state: "fine"; readonly share: number }
  | { readonly name: "budget"; readonly state: "problem"; readonly kind: "near" | "reached"; readonly budget: Budget; readonly used: number; readonly when: When }
  | { readonly name: "usage"; readonly state: "fine" }
  /** Pas assez de jours pour savoir ce qui est ordinaire. */
  | { readonly name: "usage"; readonly state: "later" }
  | { readonly name: "usage"; readonly state: "problem"; readonly kind: "unusual"; readonly creations: number; readonly ordinary: number; readonly when: When }
  | { readonly name: "usage"; readonly state: "problem"; readonly kind: "attempts"; readonly destroyed: number; readonly when: When };

/** En deçà, une semaine n'est pas passée : on ne sait pas encore ce qui est ordinaire. */
export const DAYS_TO_COMPARE = 7;

const { alerts } = dashboardConfig;
const { calls, daily } = projectConfig.limits;
const LIMITS: Readonly<Record<Budget, number>> = { ...daily, calls: calls.perDay };

/** Une journée récente, et comment la nommer. */
interface Recent {
  readonly when: When;
  readonly totals: DayTotals;
}

/** Les erreurs du service. Quelques-unes hier n'appellent plus rien : le graphique les montre. */
function failureChecks(history: readonly Day[], recent: readonly Recent[]): ActivityCheck[] {
  const found = recent.flatMap(({ when, totals: { failures } }): ActivityCheck[] => {
    if (failures === undefined) return [];
    const failed = failedActions(failures);
    if (failed >= alerts.failures) return [{ name: "failures", state: "problem", failures, when }];
    return failed > 0 && when === "today" ? [{ name: "failures", state: "notice", failures, when }] : [];
  });
  const [latest] = found;
  // Une panne aujourd'hui suffit à alerter ; quelques erreurs aujourd'hui n'effacent pas la panne d'hier.
  if (latest !== undefined) return latest.state === "problem" ? [latest] : found;
  const counted = history.some(({ totals }) => totals?.failures !== undefined);
  return [{ name: "failures", state: counted ? "fine" : "later" }];
}

/** Ce que mesure un plafond : celui des créations compte aussi les demandes de secret. */
function usedOf(totals: DayTotals, budget: Budget): number {
  return budget === "creations" ? secretsAndRequests(totals) : (totals[budget] ?? 0);
}
const shareOf = (totals: DayTotals, budget: Budget) => usedOf(totals, budget) / LIMITS[budget];

/**
 * Un fichier qui ferait dépasser le volume du jour est refusé d'avance : le plafond joue donc un
 * peu avant 100 %, dès qu'il ne reste plus la place du plus gros fichier permis. Celui des requêtes
 * aussi : la création ferme quand il en reste juste assez pour ouvrir ce qui est déjà parti.
 */
function isReached(totals: DayTotals, budget: Budget): boolean {
  if (budget === "calls") return shareOf(totals, budget) >= calls.closesAt;
  const room = budget === "bytes" ? projectConfig.limits.fileMaxBytes : 1;
  return usedOf(totals, budget) + room > LIMITS[budget];
}

/** Un texte ne pèse rien dans le volume, et une visite ne crée rien : les plafonds se surveillent chacun pour soi. */
function budgetChecks(today: DayTotals, yesterday: DayTotals | null): ActivityCheck[] {
  const problems = BUDGETS.flatMap((budget): ActivityCheck[] => {
    const about = (kind: "near" | "reached", when: When, totals: DayTotals): ActivityCheck[] => [
      { name: "budget", state: "problem", kind, budget, used: usedOf(totals, budget), when },
    ];
    if (isReached(today, budget)) return about("reached", "today", today);
    if (shareOf(today, budget) >= alerts.budgetShare) return about("near", "today", today);
    if (yesterday !== null && isReached(yesterday, budget)) return about("reached", "yesterday", yesterday);
    return [];
  });
  if (problems.length > 0) return problems;
  return [{ name: "budget", state: "fine", share: Math.max(...BUDGETS.map((budget) => shareOf(today, budget))) }];
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const high = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? high : ((sorted[middle - 1] ?? high) + high) / 2;
}

/** Le nombre de secrets d'une journée ordinaire, sans les demandes : la médiane, qu'une journée folle ne déplace pas. */
function ordinaryDay(history: readonly Day[]): number | null {
  const complete = history.filter((day) => day.complete);
  return complete.length < DAYS_TO_COMPARE ? null : median(complete.map(({ totals }) => totals?.creations ?? 0));
}

/** Bien au-dessus d'une journée ordinaire. */
const isUnusual = ({ creations }: DayTotals, ordinary: number) => creations >= Math.max(alerts.unusualCreations, alerts.unusualTimes * ordinary);

/** Aujourd'hui sort déjà de l'ordinaire. Faux tant qu'on ne sait pas ce qui est ordinaire. */
export function isTodayUnusual(history: readonly Day[]): boolean {
  const ordinary = ordinaryDay(history);
  return ordinary !== null && isUnusual(history.at(-1)?.totals ?? NOTHING, ordinary);
}

function usageChecks(history: readonly Day[], recent: readonly Recent[]): ActivityCheck[] {
  const attempts = recent
    .filter(({ totals }) => totals.endings.attempts >= alerts.attempts)
    .map(({ when, totals }): ActivityCheck => ({ name: "usage", state: "problem", kind: "attempts", destroyed: totals.endings.attempts, when }));
  const ordinary = ordinaryDay(history);
  if (ordinary === null) return attempts.length > 0 ? attempts.slice(0, 1) : [{ name: "usage", state: "later" }];
  const unusual = recent
    .filter(({ totals }) => isUnusual(totals, ordinary))
    .map(({ when, totals }): ActivityCheck => ({ name: "usage", state: "problem", kind: "unusual", creations: totals.creations, ordinary, when }));
  // La plus récente suffit : la veille se lit sur le graphique.
  const problems = [...unusual.slice(0, 1), ...attempts.slice(0, 1)];
  return problems.length > 0 ? problems : [{ name: "usage", state: "fine" }];
}

/** Aujourd'hui et hier seulement : une alerte plus ancienne n'appelle plus rien à faire. */
export function activityChecks(history: readonly Day[]): readonly ActivityCheck[] {
  const today = history.at(-1)?.totals ?? NOTHING;
  const yesterday = history.at(-2)?.totals ?? null;
  const recent: readonly Recent[] = [{ when: "today", totals: today }, ...(yesterday === null ? [] : [{ when: "yesterday" as const, totals: yesterday }])];
  return [...failureChecks(history, recent), ...budgetChecks(today, yesterday), ...usageChecks(history, recent)];
}
