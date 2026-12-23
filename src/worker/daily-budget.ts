/**
 * Une journée du service : un Durable Object par jour UTC, qui compte les secrets créés, les
 * demandes de secret, le volume des fichiers reçus, la façon dont les secrets se terminent et les
 * actions que le service a manquées. Le lendemain, c'est un autre objet, parti de zéro.
 *
 * Il tient le plafond du jour, et garde ses totaux pour le tableau de bord pendant
 * `limits.totalsDays`, puis s'efface. Il ne reçoit que des tailles, des fins et ce que voulait faire
 * un visiteur quand le service a échoué : ni identifiant de secret, ni adresse IP, ni message d'erreur.
 *
 * Une création refusée n'écrit rien, pas même un compte des refus : un robot arrivé au plafond
 * n'aurait qu'à insister pour épuiser les écritures du jour, dont l'ouverture des secrets a besoin.
 */
import { DurableObject } from "cloudflare:workers";
import { projectConfig } from "../project/config/index";
import { type DayTotals, type Ending, type FailedAction, failedActions, type Failures, NO_ENDINGS, NO_FAILURES, secretsAndRequests } from "../shared/daily-totals";
import { PART_BYTES } from "../shared/layout";

export interface DailyLimits {
  /** Secrets et demandes de secret créés par jour. */
  readonly creations: number;
  /** Octets chiffrés de fichiers déposés par jour (`countedBytes`) ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
}

/** Ce qui a été créé et déposé dans la journée. */
export type DailyUsage = Required<Pick<DayTotals, "creations" | "requests" | "bytes">>;

/** Clés des trois seuls enregistrements de l'objet : ce que mesure le plafond, les fins, et les actions manquées. */
export const USAGE_KEY = "usage";
const ENDINGS_KEY = "endings";
const FAILURES_KEY = "failures";

/**
 * Délai avant d'effacer la journée, compté depuis sa première écriture : elle se lit jusqu'au
 * bout du dernier jour gardé, et rien n'y reste plus longtemps que ne le disent les mentions légales.
 */
const KEEP_MS = projectConfig.limits.totalsDays * 24 * 60 * 60 * 1000;

/**
 * Ce que compte un fichier, ou un seul de ses morceaux, dans le volume du jour : ses octets, et au
 * moins `limits.countedPartMinBytes` par morceau. Seul le dernier morceau d'un fichier peut être petit.
 */
export function countedBytes(bytes: number): number {
  const lastPart = bytes % PART_BYTES || PART_BYTES;
  return bytes + Math.max(0, projectConfig.limits.countedPartMinBytes - lastPart);
}

export class DailyBudget extends DurableObject<Env> {
  /**
   * Compte un secret, ou le refuse s'il ferait dépasser le plafond du jour. Un fichier doit
   * tenir dans le volume qui reste (`announcedBytes`, 0 pour un texte), mais ses octets ne
   * comptent qu'en arrivant (`receive`) : annoncer de gros fichiers sans les envoyer ne bloque
   * personne. Une création refusée ne compte pas.
   */
  async reserve(announcedBytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.usage();
    if (secretsAndRequests(used) + 1 > limits.creations || used.bytes + countedBytes(announcedBytes) > limits.bytes) return false;
    await this.save(USAGE_KEY, { ...used, creations: used.creations + 1 });
    return true;
  }

  /** De même pour une demande de secret, sous le même plafond, mais comptée à part. */
  async reserveRequest(limits: DailyLimits): Promise<boolean> {
    const used = this.usage();
    if (secretsAndRequests(used) + 1 > limits.creations) return false;
    await this.save(USAGE_KEY, { ...used, requests: used.requests + 1 });
    return true;
  }

  /** Compte un morceau de fichier qui arrive, ou le refuse au-delà du plafond. */
  async receive(partBytes: number, limits: DailyLimits): Promise<boolean> {
    const used = this.usage();
    const bytes = used.bytes + countedBytes(partBytes);
    if (bytes > limits.bytes) return false;
    await this.save(USAGE_KEY, { ...used, bytes });
    return true;
  }

  /** Compte la fin d'un secret, sans savoir lequel. */
  async countEnding(ending: Ending): Promise<void> {
    const endings = this.endings();
    await this.save(ENDINGS_KEY, { ...endings, [ending]: endings[ending] + 1 });
  }

  /** Compte une action que le service a manquée, sans savoir de qui, jusqu'à `limits.countedFailures`. */
  async countFailure(action: FailedAction): Promise<void> {
    const failures = this.failures();
    if (failedActions(failures) >= projectConfig.limits.countedFailures) return;
    await this.save(FAILURES_KEY, { ...failures, [action]: failures[action] + 1 });
  }

  /** Les totaux du jour ; null si rien n'y a été compté. Lire n'écrit rien. */
  async totals(): Promise<DayTotals | null> {
    if (this.isEmpty()) return null;
    return { ...this.usage(), endings: this.endings(), failures: this.failures() };
  }

  /** Une journée commencée avant une mise en ligne peut ne pas connaître tous les nombres : ils y valent zéro. */
  private usage(): DailyUsage {
    return { creations: 0, requests: 0, bytes: 0, ...this.ctx.storage.kv.get<Partial<DailyUsage>>(USAGE_KEY) };
  }

  private endings(): DayTotals["endings"] {
    return this.ctx.storage.kv.get<DayTotals["endings"]>(ENDINGS_KEY) ?? NO_ENDINGS;
  }

  private failures(): Failures {
    return this.ctx.storage.kv.get<Failures>(FAILURES_KEY) ?? NO_FAILURES;
  }

  private isEmpty(): boolean {
    return [USAGE_KEY, ENDINGS_KEY, FAILURES_KEY].every((key) => this.ctx.storage.kv.get(key) === undefined);
  }

  private async save(key: string, value: DailyUsage | DayTotals["endings"] | Failures): Promise<void> {
    const first = this.isEmpty();
    this.ctx.storage.kv.put(key, value);
    if (first) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
