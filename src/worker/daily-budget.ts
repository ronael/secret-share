/**
 * Une journée du service : un Durable Object par jour UTC, qui compte les secrets créés, les
 * demandes de secret, le volume des fichiers reçus, la façon dont les secrets se terminent, les
 * actions que le service a manquées et, à peu près, les requêtes reçues (calls.ts). Le lendemain,
 * c'est un autre objet, parti de zéro.
 *
 * Il tient le plafond du jour, et garde ses totaux pour le tableau de bord pendant
 * `limits.totalsDays`, puis s'efface. Il ne reçoit que des tailles, des fins, ce que voulait faire un
 * visiteur quand le service a échoué, le pays d'où l'on crée, et si c'est un contrôle automatique : ni
 * identifiant de secret, ni adresse IP, ni message d'erreur.
 *
 * Quand le plafond approche, il compte aussi ce que prend chaque connexion, connue de lui par un
 * numéro que des milliers d'autres partagent (line.ts), et refuse celle qui a déjà sa part : les
 * autres créent encore. Ces compteurs-là s'effacent à minuit UTC, et personne ne les lit.
 *
 * Une création refusée n'écrit rien, pas même un compte des refus : un robot arrivé au plafond
 * n'aurait qu'à insister pour épuiser les écritures du jour, dont l'ouverture des secrets a besoin.
 */
import { DurableObject } from "cloudflare:workers";
import { projectConfig } from "../project/config/index";
import { type Countries, type DayTotals, type Ending, type FailedAction, failedActions, type Failures, NO_ENDINGS, NO_FAILURES, secretsAndRequests } from "../shared/daily-totals";
import { DAY_MS, nextUtcDay } from "../shared/day";
import { FILE_CIPHERTEXT_MAX_BYTES, PART_BYTES } from "../shared/layout";
import { waitingPause } from "../shared/pace";
import type { ErrorCode, ServiceState } from "../shared/protocol";
import { LINE_NUMBERS } from "./line";

export interface DailyLimits {
  /** Secrets et demandes de secret créés par jour. */
  readonly creations: number;
  /** Octets chiffrés de fichiers déposés par jour (`countedBytes`) ; les textes, petits, n'y comptent pas. */
  readonly bytes: number;
}

/** Ces plafonds, et d'où vient ce qu'on dépose. */
export interface DailyTerms extends DailyLimits {
  /** La connexion (`lineNumber`) ; aucune si la création est réservée, donc sans part à tenir. */
  readonly line?: number;
  /** Un contrôle automatique, qui l'a déclaré (`CHECK_HEADER`). */
  readonly check?: boolean | undefined;
  /** Le pays de la connexion, compté quand un visiteur crée : ni pour un contrôle, ni pour chaque morceau d'un fichier. */
  readonly country?: string;
}

/** Pourquoi la journée refuse : elle est pleine, ou cette connexion y a déjà pris sa part. */
export type DailyRefusal = Extract<ErrorCode, "daily-limit" | "line-limit">;

/** Ce qui a été créé et déposé dans la journée. */
export type DailyUsage = Required<Pick<DayTotals, "creations" | "requests" | "bytes">>;

/**
 * De quoi tenir le plafond, et dans le même enregistrement, pour ne pas écrire une fois de plus :
 * `checks`, la part des contrôles automatiques, `countries`, celle de chaque pays, et `lines`, les
 * places prises par chaque connexion, quand on les compte. Une journée commencée par une version qui
 * ne connaissait pas `checks` finit sans : ce qui manquerait à cette part passerait pour des visiteurs.
 * Les pays, eux, se comptent dès la première écriture de la suivante : ce qui leur manque ne fausse rien.
 */
interface DayRecord extends DailyUsage {
  /** Les requêtes, à peu près (`countCalls`). Absent d'une journée commencée par une version qui ne les comptait pas. */
  readonly calls?: number;
  readonly checks?: DailyUsage;
  readonly countries?: Countries;
  readonly lines?: Uint16Array;
}

/** Comment les secrets se sont terminés ; `checks`, là aussi, est la part des contrôles automatiques. */
type EndingsRecord = DayTotals["endings"] & { readonly checks?: DayTotals["endings"] };

const NO_USAGE: DailyUsage = { creations: 0, requests: 0, bytes: 0 };

/** Clés des trois seuls enregistrements de l'objet : ce que mesure le plafond, les fins, et les actions manquées. */
export const USAGE_KEY = "usage";
const ENDINGS_KEY = "endings";
const FAILURES_KEY = "failures";

/**
 * Délai avant d'effacer la journée, compté depuis sa première écriture : elle se lit jusqu'au
 * bout du dernier jour gardé, et rien n'y reste plus longtemps que ne le disent les mentions légales.
 */
const KEEP_MS = projectConfig.limits.totalsDays * DAY_MS;

/**
 * Ce que compte un fichier, ou un seul de ses morceaux, dans le volume du jour : ses octets, et au
 * moins `limits.countedPartMinBytes` par morceau. Seul le dernier morceau d'un fichier peut être petit.
 */
export function countedBytes(bytes: number): number {
  const lastPart = bytes % PART_BYTES || PART_BYTES;
  return bytes + Math.max(0, projectConfig.limits.countedPartMinBytes - lastPart);
}

/**
 * Reste-t-il de la place aujourd'hui pour un secret de plus, de tant d'octets (0 pour un texte) ? Plus aucune quand
 * les requêtes du jour s'épuisent : un secret créé là ne s'ouvrirait peut-être pas avant le lendemain.
 */
function hasRoom(used: DayRecord, limits: DailyLimits, bytes: number): boolean {
  const { perDay, closesAt } = projectConfig.limits.calls;
  if ((used.calls ?? 0) >= perDay * closesAt) return false;
  return secretsAndRequests(used) + 1 <= limits.creations && used.bytes + countedBytes(bytes) <= limits.bytes;
}

/**
 * La journée, avec ceci en plus : dans son total, puis dans la part des contrôles automatiques, ou dans celle du pays
 * d'où un visiteur l'a créé. Ses requêtes comptent aussi, d'avance, ce que les objets recevront de plus que le Worker.
 */
function withMore(used: DayRecord, more: Partial<DailyUsage>, { check = false, country }: DailyTerms): DayRecord {
  const plus = (to: DailyUsage): DailyUsage => ({
    creations: to.creations + (more.creations ?? 0),
    requests: to.requests + (more.requests ?? 0),
    bytes: to.bytes + (more.bytes ?? 0),
  });
  const { checks, countries = {} } = used;
  const created = (more.creations ?? 0) + (more.requests ?? 0);
  const { perCreation, perPart } = projectConfig.limits.calls.onlyObjects;
  const calls = (used.calls ?? 0) + created * perCreation + (more.bytes === undefined ? 0 : perPart);
  const next = { ...used, ...plus(used), calls, countries };
  if (check) return checks === undefined ? next : { ...next, checks: plus(checks) };
  if (country === undefined || created === 0) return next;
  return { ...next, countries: { ...countries, [country]: (countries[country] ?? 0) + created } };
}

/**
 * Ce qu'une même connexion peut prendre, au point où en est la journée ; null tant qu'il reste de la
 * place pour tous. Les fichiers se serrent aussi quand c'est leur volume qui se remplit, pas les textes.
 */
function lineShare(used: DailyUsage, limits: DailyLimits, isFile: boolean): number | null {
  const filled = Math.max(secretsAndRequests(used) / limits.creations, isFile ? used.bytes / limits.bytes : 0);
  return projectConfig.limits.lineShares.findLast(({ from }) => filled >= from)?.share ?? null;
}

export class DailyBudget extends DurableObject<Env> {
  /**
   * Les actions manquées, quand elles n'ont pas pu s'écrire : le quota d'écritures du jour est épuisé, et c'est
   * justement là qu'elles se multiplient. Le tableau de bord les lit quand même, tant que l'objet reste en mémoire,
   * et chacune qui arrive l'y garde.
   */
  private unsaved: Failures | null = null;

  /**
   * Compte un secret, ou dit pourquoi la journée le refuse. Un fichier doit tenir dans le volume
   * qui reste (`announcedBytes`, 0 pour un texte), mais ses octets ne comptent qu'en arrivant
   * (`receive`) : annoncer de gros fichiers sans les envoyer ne bloque personne. Une création
   * refusée ne compte pas.
   */
  async reserve(announcedBytes: number, terms: DailyTerms): Promise<true | DailyRefusal> {
    const used = this.usage();
    if (!hasRoom(used, terms, announcedBytes)) return "daily-limit";
    return this.take(withMore(used, { creations: 1 }, terms), terms.line, lineShare(used, terms, announcedBytes > 0));
  }

  /** De même pour une demande de secret, sous le même plafond, mais comptée à part. */
  async reserveRequest(terms: DailyTerms): Promise<true | DailyRefusal> {
    const used = this.usage();
    if (!hasRoom(used, terms, 0)) return "daily-limit";
    return this.take(withMore(used, { requests: 1 }, terms), terms.line, lineShare(used, terms, false));
  }

  /** Compte un morceau de fichier qui arrive, ou le refuse. Un fichier commencé finit, même si la part de sa connexion est prise. */
  async receive(partBytes: number, terms: DailyTerms): Promise<true | DailyRefusal> {
    const used = this.usage();
    const bytes = countedBytes(partBytes);
    if (used.bytes + bytes > terms.bytes) return "daily-limit";
    const share = lineShare(used, terms, true);
    return this.take(withMore(used, { bytes }, terms), terms.line, share === null ? null : share + projectConfig.limits.linePartsBeyondShare);
  }

  /** Enregistre `next`, où cette connexion a pris une place de plus, sauf si elle avait déjà pris les `share` siennes. */
  private async take(next: DayRecord, line: number | undefined, share: number | null): Promise<true | "line-limit"> {
    if (line === undefined || share === null) {
      await this.save(USAGE_KEY, next);
      return true;
    }
    const lines = next.lines ?? new Uint16Array(LINE_NUMBERS);
    const taken = lines[line] ?? 0;
    if (taken >= share) return "line-limit";
    lines[line] = taken + 1;
    await this.save(USAGE_KEY, { ...next, lines });
    if (next.lines === undefined) await this.ctx.storage.setAlarm(nextUtcDay(Date.now()));
    return true;
  }

  /** Compte la fin d'un secret, sans savoir lequel. `check` : un contrôle automatique l'avait créé. */
  async countEnding(ending: Ending, check = false): Promise<void> {
    const endings = this.endings();
    const plus = (to: DayTotals["endings"]) => ({ ...to, [ending]: to[ending] + 1 });
    await this.save(ENDINGS_KEY, { ...plus(endings), ...(check && endings.checks !== undefined ? { checks: plus(endings.checks) } : {}) });
  }

  /** Compte une action que le service a manquée, sans savoir de qui, jusqu'à `limits.countedFailures`. */
  async countFailure(action: FailedAction): Promise<void> {
    const failures = this.failures();
    if (failedActions(failures) >= projectConfig.limits.countedFailures) return;
    this.unsaved = { ...failures, [action]: failures[action] + 1 };
    await this.save(FAILURES_KEY, this.unsaved);
    this.unsaved = null;
  }

  /** Une requête tirée au sort se signale : elle compte pour toutes celles qui ne l'ont pas été. Le jour épuisé, il n'y a plus rien à en apprendre, et plus rien ne s'écrit. */
  async countCalls(): Promise<void> {
    const { perDay, reports } = projectConfig.limits.calls;
    const used = this.usage();
    const { calls = 0 } = used;
    if (calls < perDay) await this.save(USAGE_KEY, { ...used, calls: calls + Math.ceil(perDay / reports) });
  }

  /** La plus longue pause à conseiller à qui attend une réponse, en secondes ; null un jour ordinaire. Lire n'écrit rien. */
  async waitingPause(): Promise<number | null> {
    return waitingPause(this.usage().calls ?? 0, Date.now());
  }

  /** Ce que la journée peut encore recevoir, sans dire combien. Lire n'écrit rien. */
  async serviceState(limits: DailyLimits): Promise<ServiceState> {
    const used = this.usage();
    if (!hasRoom(used, limits, 0)) return "full";
    // Le plus gros fichier permis doit encore passer : sinon, on ne peut plus dire que tout passe.
    return hasRoom(used, limits, FILE_CIPHERTEXT_MAX_BYTES) ? "ready" : "limited";
  }

  /** Les totaux du jour ; null si rien n'y a été compté. Lire n'écrit rien. */
  async totals(): Promise<DayTotals | null> {
    if (this.unsaved === null && this.isEmpty()) return null;
    const { creations, requests, bytes, calls, checks: checkUsage, countries } = this.usage();
    const { checks: checkEndings, ...endings } = this.endings();
    return {
      creations,
      requests,
      bytes,
      endings,
      failures: this.failures(),
      ...(calls === undefined ? {} : { calls }),
      ...(checkUsage === undefined || checkEndings === undefined ? {} : { checks: { ...checkUsage, endings: checkEndings } }),
      ...(countries === undefined ? {} : { countries }),
    };
  }

  /** Une journée commencée avant une mise en ligne peut ne pas connaître tous les nombres : ils y valent zéro, sauf `calls`, `checks` et `countries`, qui y manquent. */
  private usage(): DayRecord {
    const stored = this.ctx.storage.kv.get<Partial<DayRecord>>(USAGE_KEY);
    return stored === undefined ? { ...NO_USAGE, calls: 0, checks: NO_USAGE, countries: {} } : { ...NO_USAGE, ...stored };
  }

  private endings(): EndingsRecord {
    return this.ctx.storage.kv.get<EndingsRecord>(ENDINGS_KEY) ?? { ...NO_ENDINGS, checks: NO_ENDINGS };
  }

  private failures(): Failures {
    return this.unsaved ?? this.ctx.storage.kv.get<Failures>(FAILURES_KEY) ?? NO_FAILURES;
  }

  private isEmpty(): boolean {
    return [USAGE_KEY, ENDINGS_KEY, FAILURES_KEY].every((key) => this.ctx.storage.kv.get(key) === undefined);
  }

  private async save(key: string, value: DayRecord | EndingsRecord | Failures): Promise<void> {
    const first = this.isEmpty();
    this.ctx.storage.kv.put(key, value);
    if (first) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  /** À minuit UTC, si l'on comptait par connexion, seuls ces compteurs s'effacent ; la journée entière, à la date promise. */
  override async alarm(): Promise<void> {
    const { lines, ...usage } = this.usage();
    if (lines === undefined) return this.ctx.storage.deleteAll();
    this.ctx.storage.kv.put(USAGE_KEY, usage);
    // Sa première écriture a au plus un jour : elle ne restera pas plus longtemps que prévu.
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS - DAY_MS);
  }
}
