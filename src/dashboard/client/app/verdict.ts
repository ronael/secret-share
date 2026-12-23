/** La phrase du haut du tableau : tout va-t-il bien, et sinon, quoi regarder d'abord. */
import type { CheckState } from "../core/check";
import type { ActivityCheck } from "../features/activity/usecases/activity-checks";
import type { HealthCheck } from "../features/health/usecases/health-checks";

export type BoardCheck = ActivityCheck | HealthCheck;
/** Ce qui demande qu'on regarde : un problème, ou un point à surveiller. */
export type BoardProblem = Extract<BoardCheck, { state: "notice" | "problem" }>;

export type Verdict =
  /** On attend encore des réponses, et rien d'inquiétant n'est arrivé. */
  | { readonly name: "checking" }
  /** Rien n'a jamais répondu. */
  | { readonly name: "unreachable" }
  /** `others` : combien d'autres points sont à regarder ; `rest` : ce qu'on sait de tous ceux qui restent. */
  | { readonly name: "problem"; readonly worst: BoardProblem; readonly others: number; readonly rest: "fine" | "pending" | "unknown" }
  /** Le site n'a jamais été mis en ligne. */
  | { readonly name: "offline" }
  /** Rien d'anormal, mais des réponses manquent. */
  | { readonly name: "partial" }
  | { readonly name: "fine" };

/**
 * Du plus pressant au moins pressant : ce qui prive les gens du service, puis ce qui pourrait les
 * tromper. Un point à surveiller passe après tout ce qui est à régler.
 */
function urgency(check: BoardProblem): number {
  if (check.state === "notice") return 11;
  switch (check.name) {
    case "site":
      return 0;
    case "integrity":
      return check.kind === "failed" ? 1 : 7;
    case "failures":
      return check.when === "today" ? 2 : 8;
    case "budget":
      if (check.when === "yesterday") return 8;
      return check.kind === "reached" ? 3 : 6;
    case "usage":
      return check.kind === "attempts" ? 4 : 5;
    case "tests":
      return 9;
    case "contact":
      return 10;
  }
}

export function isProblem(check: BoardCheck): check is BoardProblem {
  return check.state === "problem" || check.state === "notice";
}

/** Les problèmes d'abord, du plus pressant au moins pressant ; le reste garde son ordre. */
export function orderChecks(checks: readonly BoardCheck[]): readonly BoardCheck[] {
  const problems = checks.filter(isProblem).toSorted((a, b) => urgency(a) - urgency(b));
  return [...problems, ...checks.filter((check) => !isProblem(check))];
}

export function verdictOf(checks: readonly BoardCheck[]): Verdict {
  const all = (state: CheckState) => checks.every((check) => check.state === state);
  const some = (state: CheckState) => checks.some((check) => check.state === state);
  const missing = (["pending", "unknown"] as const).find(some);
  const [worst, ...others] = orderChecks(checks).filter(isProblem);
  if (worst !== undefined) return { name: "problem", worst, others: others.length, rest: missing ?? "fine" };
  if (missing === "pending") return { name: "checking" };
  if (all("unknown")) return { name: "unreachable" };
  if (checks.some((check) => check.name === "integrity" && check.state === "later" && !check.online)) return { name: "offline" };
  return { name: missing === undefined ? "fine" : "partial" };
}
