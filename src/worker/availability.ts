/**
 * Le service peut-il recevoir un secret, là, maintenant ? C'est ce que demande le voyant de la page, à chaque
 * visite : n'importe qui peut poser la question, y répondre n'écrit rien, et la réponse ne donne aucun chiffre.
 */
import { nextUtcDay } from "../shared/day";
import type { ServiceState } from "../shared/protocol";
import type { DailyLimits } from "./daily-budget";
import { HttpError } from "./http";
import { dailyBudget } from "./objects";

/** La réponse ressert ce temps-là, mais pas après minuit UTC, où tout rouvre : un robot qui insiste ne réveille pas à chaque fois le compteur du jour, dont dépend toute création. */
const KEPT_MS = 10_000;
/** Aucun fichier ne porte ce nom : seul compte que R2, où sont tous les contenus, réponde. */
const NOTHING_THERE = "service";

export class Availability {
  private last: { readonly state: ServiceState; readonly until: number } | null = null;

  constructor(private readonly daily: DailyLimits) {}

  /**
   * Le compteur du jour ou R2 ne répond pas : « unavailable », et rien n'est retenu. Cette panne ne s'ajoute pas
   * aux erreurs du jour, dont le compte est limité : les pages ouvertes la redemandent, et y noieraient les
   * créations et les ouvertures manquées.
   */
  async state(env: Env): Promise<ServiceState> {
    const now = Date.now();
    if (this.last !== null && now < this.last.until) return this.last.state;
    try {
      const [state] = await Promise.all([dailyBudget(env).serviceState(this.daily), env.BLOBS.head(NOTHING_THERE)]);
      this.last = { state, until: Math.min(now + KEPT_MS, nextUtcDay(now)) };
      return state;
    } catch {
      throw new HttpError("unavailable");
    }
  }
}
