/**
 * Le plafond de tout le service : un Durable Object par jour UTC, qui compte les
 * secrets créés et le volume des fichiers reçus. Le lendemain, c'est un autre objet,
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
   * Compte une création, ou la refuse si elle ferait dépasser le plafond du jour. Un fichier
   * doit tenir dans le volume qui reste (`announcedBytes`, 0 pour un texte), mais ses octets ne
   * comptent qu'en arrivant (`receive`) : annoncer de gros fichiers sans les envoyer ne bloque
   * personne. Une création refusée ne compte pas.
   */
  async reserve(announcedBytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.usage();
    if (used.creations + 1 > limits.creations || used.bytes + announcedBytes > limits.bytes) return false;
    await this.save({ creations: used.creations + 1, bytes: used.bytes });
    return true;
  }

  /** Compte les octets d'un morceau de fichier qui arrive, ou le refuse au-delà du plafond. */
  async receive(bytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.usage();
    if (used.bytes + bytes > limits.bytes) return false;
    await this.save({ creations: used.creations, bytes: used.bytes + bytes });
    return true;
  }

  private usage(): DailyUsage {
    return this.ctx.storage.kv.get<DailyUsage>(USAGE_KEY) ?? { creations: 0, bytes: 0 };
  }

  private async save(usage: DailyUsage): Promise<void> {
    const first = this.ctx.storage.kv.get<DailyUsage>(USAGE_KEY) === undefined;
    this.ctx.storage.kv.put(USAGE_KEY, usage);
    if (first) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
