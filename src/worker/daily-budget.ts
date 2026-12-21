/**
 * Le plafond de tout le service : un Durable Object par jour UTC, qui compte les
 * secrets créés et le volume des fichiers annoncés. Le lendemain, c'est un autre objet,
 * parti de zéro ; celui de la veille s'efface deux jours après sa première création.
 *
 * Il ne reçoit que des tailles : ni identifiant de secret, ni adresse IP. Une
 * création refusée n'écrit rien.
 */
import { DurableObject } from "cloudflare:workers";

export interface DailyLimits {
  /** Secrets créés par jour. */
  readonly creations: number;
  /** Octets chiffrés de fichiers déposés par jour ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
}

/** Ce qui a été créé et déposé dans la journée. */
export type DailyUsage = DailyLimits;

/** Clé du seul enregistrement de l'objet. */
export const USAGE_KEY = "usage";

/** Délai avant d'effacer le compteur, compté depuis sa première création. */
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

export class DailyBudget extends DurableObject<Env> {
  /**
   * Compte une création, et les octets de son fichier (0 pour un texte), ou la refuse
   * si elle ferait dépasser le plafond du jour. Une création refusée ne compte pas.
   */
  async reserve(fileBytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.ctx.storage.kv.get<DailyUsage>(USAGE_KEY);
    const next: DailyUsage = { creations: (used?.creations ?? 0) + 1, bytes: (used?.bytes ?? 0) + fileBytes };
    if (next.creations > limits.creations || next.bytes > limits.bytes) return false;
    this.ctx.storage.kv.put(USAGE_KEY, next);
    if (used === undefined) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return true;
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
