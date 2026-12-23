/**
 * Une journée du service : un Durable Object par jour UTC, qui compte les secrets créés, le
 * volume des fichiers reçus et la façon dont les secrets se terminent. Le lendemain, c'est un
 * autre objet, parti de zéro.
 *
 * Il tient le plafond du jour, et garde ses totaux pour le tableau de bord pendant
 * `limits.totalsDays`, puis s'efface. Il ne reçoit que des tailles et des fins : ni identifiant
 * de secret, ni adresse IP. Une création refusée n'écrit rien.
 */
import { DurableObject } from "cloudflare:workers";
import { projectConfig } from "../project/config/index";
import { type DayTotals, type Ending, NO_ENDINGS } from "../shared/daily-totals";

export interface DailyLimits {
  /** Secrets créés par jour. */
  readonly creations: number;
  /** Octets chiffrés de fichiers déposés par jour ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
}

/** Ce qui a été créé et déposé dans la journée. */
export type DailyUsage = DailyLimits;

/** Clés des deux seuls enregistrements de l'objet : ce que mesure le plafond, et les fins. */
export const USAGE_KEY = "usage";
const ENDINGS_KEY = "endings";

/**
 * Délai avant d'effacer la journée, compté depuis sa première écriture : elle se lit jusqu'au
 * bout du dernier jour gardé, et rien n'y reste plus longtemps que ne le disent les mentions légales.
 */
const KEEP_MS = projectConfig.limits.totalsDays * 24 * 60 * 60 * 1000;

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
    await this.save(USAGE_KEY, { creations: used.creations + 1, bytes: used.bytes } satisfies DailyUsage);
    return true;
  }

  /** Compte les octets d'un morceau de fichier qui arrive, ou le refuse au-delà du plafond. */
  async receive(bytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.usage();
    if (used.bytes + bytes > limits.bytes) return false;
    await this.save(USAGE_KEY, { creations: used.creations, bytes: used.bytes + bytes } satisfies DailyUsage);
    return true;
  }

  /** Compte la fin d'un secret, sans savoir lequel. */
  async countEnding(ending: Ending): Promise<void> {
    const endings = this.endings();
    await this.save(ENDINGS_KEY, { ...endings, [ending]: endings[ending] + 1 });
  }

  /** Les totaux du jour ; null si rien n'y a été compté. Lire n'écrit rien. */
  async totals(): Promise<DayTotals | null> {
    if (this.isEmpty()) return null;
    return { ...this.usage(), endings: this.endings() };
  }

  private usage(): DailyUsage {
    return this.ctx.storage.kv.get<DailyUsage>(USAGE_KEY) ?? { creations: 0, bytes: 0 };
  }

  private endings(): DayTotals["endings"] {
    return this.ctx.storage.kv.get<DayTotals["endings"]>(ENDINGS_KEY) ?? NO_ENDINGS;
  }

  private isEmpty(): boolean {
    const { kv } = this.ctx.storage;
    return kv.get(USAGE_KEY) === undefined && kv.get(ENDINGS_KEY) === undefined;
  }

  private async save(key: string, value: DailyUsage | DayTotals["endings"]): Promise<void> {
    const first = this.isEmpty();
    this.ctx.storage.kv.put(key, value);
    if (first) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
