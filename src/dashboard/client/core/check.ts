/** Un point que le tableau surveille, prêt à lire. */

/**
 * `later` : rien à en dire pour l'instant, et c'est normal (pas encore en ligne, pas assez de
 * jours pour comparer). `unknown` : la réponse aurait dû être là, et n'y est pas.
 */
export type CheckState = "pending" | "unknown" | "later" | "fine" | "problem";

export interface CheckLine {
  readonly id: string;
  readonly state: CheckState;
  /** Court et sans point : « Le site répond ». Celui d'un problème sert aussi de titre à la page. */
  readonly label: string;
  /** Une précision, à côté : « 2 % utilisés ». */
  readonly detail?: string | undefined;
  /** Pour un problème : ce que cela veut dire, et quoi en faire. */
  readonly explain?: string | undefined;
  readonly link?: { readonly label: string; readonly href: string } | undefined;
}

/** Un point sans réponse : un type par nom, pour qu'un nom suffise à savoir lequel on tient. */
export type Unanswered<Name extends string> = Name extends string ? { readonly name: Name; readonly state: "pending" | "unknown" } : never;

/** Ce qu'une source permet de vérifier : rien tant qu'elle n'a pas répondu, ou si elle n'a jamais répondu. */
export function missingState(source: { readonly problem: unknown }): "pending" | "unknown" {
  return source.problem === null ? "pending" : "unknown";
}
