/**
 * Ce que le tableau de bord peut demander au service, et rien d'autre : les totaux de chaque
 * jour, et effacer un lien signalé. Ce point d'entrée n'a aucune adresse sur Internet : seul un
 * Worker du même compte, lié à lui (wrangler.dashboard.jsonc), peut l'appeler.
 */
import { WorkerEntrypoint } from "cloudflare:workers";
import { projectConfig } from "../project/config/index";
import type { CountedDay } from "../shared/daily-totals";
import { lastUtcDays } from "../shared/day";
import { type GoneReason, isSecretId, type RequestGoneReason } from "../shared/protocol";
import { box, dailyBudget } from "./objects";

/**
 * Jours lus en une fois. Chacun demande un appel à son propre objet, et le plan gratuit de
 * Cloudflare limite les appels d'une même demande : à 30, on reste sous la plus basse de ses limites (50).
 */
export const DAYS_PER_READ = 30;

export class Operations extends WorkerEntrypoint<Env> {
  /**
   * Les `count` derniers jours, celui en cours compris, ou ceux d'avant `before`, du plus ancien
   * au plus récent : pas plus de `DAYS_PER_READ`, ni plus loin que ce que garde le service.
   */
  async dailyTotals(count: number, before?: string): Promise<CountedDay[]> {
    const wanted = Math.min(Math.max(Math.trunc(count) || 1, 1), DAYS_PER_READ);
    const kept = lastUtcDays(Date.now(), projectConfig.limits.totalsDays).filter((day) => before === undefined || day < before);
    return Promise.all(kept.slice(-wanted).map(async (day) => ({ day, totals: await dailyBudget(this.env, day).totals() })));
  }

  /** Efface un secret signalé, sans l'ouvrir, ou une demande : voir `SecretBox.neutralize`. */
  async neutralize(id: string): Promise<{ erased: boolean; reason: GoneReason | RequestGoneReason | null }> {
    if (!isSecretId(id)) throw new TypeError("identifiant de secret attendu");
    return box(this.env, id).neutralize();
  }
}
