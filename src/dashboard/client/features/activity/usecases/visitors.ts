/** Sépare, dans une journée, ce qu'ont fait les visiteurs des secrets de test que créent les contrôles automatiques. */
import type { Activity, DayTotals, Ending } from "../../../../../shared/daily-totals";

export interface DayParts {
  /** Le site ne reconnaît pas la personne qui le publie : ses propres secrets sont ici. */
  readonly visitors: Activity;
  /** Null : le service ne distinguait pas encore les tests, et `visitors` les contient. */
  readonly tests: Activity | null;
}

/** Combien de secrets et de demandes de test. */
export type TestCount = Pick<Activity, "creations" | "requests">;

export function partsOf({ creations, requests = 0, bytes, endings, checks }: DayTotals): DayParts {
  if (checks === undefined) return { visitors: { creations, requests, bytes, endings }, tests: null };
  const left = (name: Ending) => endings[name] - checks.endings[name];
  const visitors: Activity = {
    creations: creations - checks.creations,
    requests: requests - checks.requests,
    bytes: bytes - checks.bytes,
    endings: { opened: left("opened"), expired: left("expired"), withdrawn: left("withdrawn"), attempts: left("attempts") },
  };
  return { visitors, tests: checks };
}
