/** Où trouver les Durable Objects du service : un par secret ou par demande de secret, et un par journée. */
import { utcDay } from "../shared/day";
import type { DailyBudget } from "./daily-budget";
import type { SecretBox } from "./secret-box";

/**
 * Espace des Durable Objects. En production, ils restent dans l'Union européenne ;
 * le runtime local ne gère pas les juridictions, d'où « none » en développement et en test.
 * Toute autre valeur bloque le service plutôt que de changer de lieu sans le dire.
 */
export function inJurisdiction<T extends Rpc.DurableObjectBranded | undefined>(env: Pick<Env, "DO_JURISDICTION">, namespace: DurableObjectNamespace<T>): DurableObjectNamespace<T> {
  const jurisdiction: string = env.DO_JURISDICTION;
  if (jurisdiction === "eu") return namespace.jurisdiction("eu");
  if (jurisdiction === "none") return namespace;
  throw new Error("DO_JURISDICTION doit valoir « eu » ou « none »");
}

/** L'objet de ce secret, ou de cette demande : l'identifiant ne dit pas lequel des deux. */
export function box(env: Env, id: string): DurableObjectStub<SecretBox> {
  const namespace = inJurisdiction(env, env.SECRET_BOX);
  return namespace.get(namespace.idFromName(id));
}

/** Le compteur d'un jour UTC, celui d'aujourd'hui par défaut : un Durable Object par date. */
export function dailyBudget(env: Env, day = utcDay(Date.now())): DurableObjectStub<DailyBudget> {
  const namespace = inJurisdiction(env, env.DAILY_BUDGET);
  return namespace.get(namespace.idFromName(day));
}
