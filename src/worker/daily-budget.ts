/**
 * Le plafond de tout le service : un Durable Object par jour UTC, qui compte les
 * secrets créés et le volume chiffré annoncé. Le lendemain, c'est un autre objet,
 * parti de zéro ; celui de la veille s'efface deux jours après sa première création.
 *
 * Il ne reçoit que des tailles : ni identifiant de secret, ni adresse IP.
 */
import { DurableObject } from "cloudflare:workers";

export interface DailyLimits {
  /** Secrets créés par jour. */
  readonly creations: number;
  /** Octets chiffrés déposés par jour. */
  readonly bytes: number;
}

/** Délai avant d'effacer le compteur, compté depuis sa première création. */
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

export class DailyBudget extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS usage (slot INTEGER PRIMARY KEY CHECK (slot = 1), creations INTEGER NOT NULL, bytes INTEGER NOT NULL)",
    );
  }

  /**
   * Compte une création de `bytes` octets, ou la refuse si elle ferait dépasser
   * le plafond du jour. Une création refusée ne compte pas.
   */
  async reserve(bytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.ctx.storage.sql.exec<{ creations: number; bytes: number }>("SELECT creations, bytes FROM usage").toArray()[0];
    const next = { creations: (used?.creations ?? 0) + 1, bytes: (used?.bytes ?? 0) + bytes };
    if (next.creations > limits.creations || next.bytes > limits.bytes) return false;
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO usage (slot, creations, bytes) VALUES (1, ?, ?)", next.creations, next.bytes);
    if (used === undefined) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return true;
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
