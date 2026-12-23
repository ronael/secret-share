/** Pourquoi une source n'a pas répondu, dans des mots que l'écran sait dire. */
export type Problem =
  /** Rien n'est arrivé : réseau coupé, serveur injoignable ou trop lent. */
  | { readonly name: "network" }
  /** GitHub limite les demandes sans compte, par adresse IP ; `until` : quand il en acceptera de nouveau. */
  | { readonly name: "limited"; readonly until: number }
  /** Une réponse est arrivée, mais ce n'est pas celle qu'on attendait. */
  | { readonly name: "refused"; readonly status: number };

export class SourceError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.name);
    this.name = "SourceError";
  }
}

/** Redemander tout de suite peut-il changer la réponse ? Pas avant l'heure que GitHub a donnée. */
export function canRetry(problem: Problem): boolean {
  return problem.name !== "limited";
}

export function problemOf(error: unknown): Problem {
  return error instanceof SourceError ? error.problem : { name: "refused", status: 0 };
}

/** Le code de la réponse, si l'échec en est une ; null si rien n'est arrivé. */
export function refusedWith(error: unknown): number | null {
  const problem = problemOf(error);
  return problem.name === "refused" ? problem.status : null;
}
