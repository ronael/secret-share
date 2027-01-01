/**
 * Les Durable Objects du Worker, dans un seul processus et une seule base SQLite.
 *
 * Ce que le Worker attend de Cloudflare, et que ce fichier garde vrai :
 * - lire et écrire sont synchrones : rien ne s'intercale entre une lecture et la décision qu'elle porte ;
 * - ce qu'un objet écrit d'une traite forme un tout, déjà sur le disque quand l'appel répond ;
 * - une alarme finit toujours par sonner, même si le service était arrêté à son heure.
 */
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { deserialize, serialize } from "node:v8";
import { say } from "./language";
import { reportFailure } from "./log";

/**
 * EXCLUSIVE : deux services sur le même dossier donneraient deux fois un secret ; le second ne démarre pas.
 * FULL et fullfsync : une écriture annoncée résiste à une coupure de courant, sur macOS aussi.
 * secure_delete : ce qui s'efface est remplacé par des zéros.
 */
const SETUP = `
  PRAGMA locking_mode = EXCLUSIVE;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA fullfsync = ON;
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS records (object TEXT, key TEXT, value BLOB NOT NULL, PRIMARY KEY (object, key)) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS alarms (object TEXT PRIMARY KEY, due INTEGER NOT NULL) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS alarms_by_due ON alarms (due);
`;

/** Une alarme qui échoue sonne de nouveau après ce délai. */
const RETRY_MS = 60_000;
/** Après un long arrêt, les alarmes en retard sonnent par groupes de cette taille. */
const ALARMS_AT_ONCE = 100;

type ObjectClass = new (ctx: never, env: never) => object;
type Instance = Record<string, (...args: unknown[]) => unknown>;

/** Un objet en mémoire, le temps qu'on s'en sert : ses appels simultanés partagent la même instance. */
interface Awake {
  readonly instance: Instance;
  uses: number;
  /** Son alarme a été mise depuis qu'elle a commencé à sonner. */
  rearmed: boolean;
}

export class ObjectHost {
  private readonly database: DatabaseSync;
  private readonly sql: Record<"read" | "save" | "forget" | "setAlarm" | "dropAlarm" | "due", StatementSync>;
  private readonly classes = new Map<string, ObjectClass>();
  private readonly awake = new Map<string, Awake>();
  /** Tenue quand la dernière transaction ouverte est sur le disque. */
  private written = Promise.resolve();
  /** Combien de transactions se sont perdues, le disque plein par exemple. */
  private lost = 0;

  constructor(
    file: string,
    private readonly env: object,
  ) {
    this.database = new DatabaseSync(file);
    this.database.exec(SETUP);
    this.sql = {
      read: this.database.prepare("SELECT value FROM records WHERE object = ? AND key = ?"),
      save: this.database.prepare("REPLACE INTO records VALUES (?, ?, ?)"),
      forget: this.database.prepare("DELETE FROM records WHERE object = ?"),
      setAlarm: this.database.prepare("REPLACE INTO alarms VALUES (?, ?)"),
      dropAlarm: this.database.prepare("DELETE FROM alarms WHERE object = ?"),
      due: this.database.prepare("SELECT object FROM alarms WHERE due <= ? ORDER BY due"),
    };
  }

  /** L'espace de noms d'une classe, tel que le Worker s'en sert : `namespace.get(namespace.idFromName(nom))`. */
  namespace(name: string, type: ObjectClass): object {
    this.classes.set(name, type);
    return {
      idFromName: (id: string) => `${name}/${id}`,
      get: (object: string) =>
        new Proxy({}, {
          // Sans `then`, sinon `await` prendrait l'objet pour une promesse.
          get: (_, method) => (method === "then" || typeof method === "symbol" ? undefined : (...args: unknown[]) => this.call(object, method, args)),
        }),
    };
  }

  /** Appelle une méthode d'un objet. La réponse ne part qu'une fois sur le disque ce que l'appel a écrit ; perdu, l'appel échoue. */
  async call(object: string, method: string, args: unknown[] = []): Promise<unknown> {
    const { lost } = this;
    const result = await this.using(object, (instance) => instance[method]?.(...args));
    this.expectNoLoss(lost);
    return result;
  }

  /** Garde un objet en mémoire le temps d'un travail. */
  async using<T>(object: string, work: (instance: Instance, awake: Awake) => T | Promise<T>): Promise<T> {
    const awake = this.awake.get(object) ?? { instance: this.instantiate(object), uses: 0, rearmed: false };
    this.awake.set(object, awake);
    awake.uses++;
    try {
      return await work(awake.instance, awake);
    } finally {
      awake.uses--;
      if (awake.uses === 0) this.awake.delete(object);
    }
  }

  /** Vrai tant qu'un objet travaille, même après avoir répondu (`waitUntil`). */
  get busy(): boolean {
    return this.awake.size > 0;
  }

  /** Fait sonner, une fois chacune, les alarmes dont l'heure est passée. */
  async ringDueAlarms(): Promise<void> {
    const late = this.sql.due.all(Date.now()).map(({ object }) => String(object));
    const ring = (object: string) => this.ring(object).catch((error: unknown) => reportFailure(say("Alarme en échec", "Alarm failed"), error));
    while (late.length > 0) await Promise.all(late.splice(0, ALARMS_AT_ONCE).map(ring));
  }

  /**
   * Fait sonner l'alarme d'un objet, qui peut la remettre. Sinon elle s'efface quand il a fini, et
   * pas avant : si le service s'arrête net ou si l'objet échoue, elle sonnera de nouveau.
   */
  async ring(object: string): Promise<void> {
    await this.using(object, async (_, awake) => {
      awake.rearmed = false;
      try {
        await this.call(object, "alarm");
      } catch (error) {
        if (!awake.rearmed) await this.write(this.sql.setAlarm, object, Date.now() + RETRY_MS);
        throw error;
      }
      if (!awake.rearmed) await this.write(this.sql.dropAlarm, object);
    });
  }

  /** Vide le journal de SQLite, qui garde sinon un temps une copie de ce qui vient d'être effacé. */
  tidy(): void {
    this.database.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }

  close(): void {
    this.database.close();
  }

  private instantiate(object: string): Instance {
    const type = this.classes.get(object.slice(0, object.indexOf("/")));
    if (type === undefined) throw new Error("classe d'objet inconnue");
    const ctx = { storage: this.storageOf(object), waitUntil: (work: Promise<unknown>) => void this.using(object, () => work.catch(() => undefined)) };
    return new type(ctx as never, this.env as never) as Instance;
  }

  /** Ce que voit un objet : ses enregistrements, et son alarme. */
  private storageOf(object: string) {
    return {
      kv: {
        get: (key: string): unknown => {
          const row = this.sql.read.get(object, key);
          return row === undefined ? undefined : deserialize(row["value"] as Uint8Array);
        },
        put: (key: string, value: unknown): void => void this.write(this.sql.save, object, key, serialize(value)),
      },
      setAlarm: (due: number): Promise<void> => {
        const awake = this.awake.get(object);
        if (awake !== undefined) awake.rearmed = true;
        return this.write(this.sql.setAlarm, object, due);
      },
      deleteAll: (): Promise<void> => {
        void this.write(this.sql.forget, object);
        return this.write(this.sql.dropAlarm, object);
      },
    };
  }

  /**
   * Écrit dans la transaction en cours, qui se ferme dès que le code s'arrête pour attendre : un état
   * et son alarme, écrits d'affilée, arrivent ensemble sur le disque, ou pas du tout.
   */
  private write(statement: StatementSync, ...values: SQLInputValue[]): Promise<void> {
    if (!this.database.isTransaction) {
      this.database.exec("BEGIN");
      const { lost } = this;
      this.written = Promise.resolve().then(() => {
        this.expectNoLoss(lost);
        this.orLose(() => this.database.exec("COMMIT"));
      });
      // Qui n'attend pas cette promesse l'apprend à la fin de son appel.
      this.written.catch(() => undefined);
    }
    this.orLose(() => statement.run(...values));
    return this.written;
  }

  /** Une écriture qui échoue annule toute la transaction. */
  private orLose(step: () => unknown): void {
    try {
      step();
    } catch (error) {
      this.lost++;
      // Selon l'erreur, SQLite a déjà tout annulé lui-même.
      if (this.database.isTransaction) this.database.exec("ROLLBACK");
      throw error;
    }
  }

  /** `lost` : le compte relevé au début d'un travail, qui échoue si une transaction s'est perdue depuis. */
  private expectNoLoss(lost: number): void {
    if (this.lost !== lost) throw new Error("écriture perdue");
  }
}
