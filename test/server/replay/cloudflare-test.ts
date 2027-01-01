/** « cloudflare:test » pour les mêmes tests : de quoi entrer dans un objet, le chasser de la mémoire et faire sonner son alarme, sans le runtime de Cloudflare. */
import { database, nameOf, objects } from "./host";

const alarm = database.prepare("SELECT due FROM alarms WHERE object = ?");
const dropAlarm = database.prepare("DELETE FROM alarms WHERE object = ?");
const records = database.prepare("SELECT key FROM records WHERE object = ? ORDER BY key");
const written = database.prepare("SELECT object FROM records UNION SELECT object FROM alarms");

interface Storage {
  readonly kv: { get: (key: string) => unknown; list?: () => [string, unknown][] };
  getAlarm?: () => Promise<number | null>;
  deleteAlarm?: () => Promise<void>;
  sql?: object;
}

/** Comment laisser partir les objets où un test est entré : il y a parfois changé quelque chose (un R2 en panne), et l'instance reste en mémoire d'ici là. */
const kept = new Map<string, () => void>();

function keep(object: string): void {
  if (!kept.has(object)) void objects.using(object, () => new Promise<void>((release) => void kept.set(object, release)));
}

const dueOf = (object: string) => (alarm.get(object)?.["due"] as number | undefined) ?? null;

/** Ajoute au stockage d'un objet, celui-là même dont il se sert, ce que seuls les tests en regardent. */
function open(object: string, storage: Storage): void {
  const keys = () => records.all(object).map(({ key }) => String(key));
  storage.kv.list = () => keys().map((key) => [key, storage.kv.get(key)]);
  // Les deux tables où Cloudflare range les enregistrements d'un objet et son alarme. Ici, aucun objet n'en a d'autre.
  const tables = () => [...(keys().length > 0 ? ["_cf_KV"] : []), ...(dueOf(object) === null ? [] : ["_cf_METADATA"])];
  storage.sql = { exec: () => ({ toArray: () => tables().map((name) => ({ name })) }) };
  storage.getAlarm = async () => dueOf(object);
  storage.deleteAlarm = async () => void dropAlarm.run(object);
}

export function runInDurableObject<T>(stub: object, work: (instance: never, state: never) => T | Promise<T>): Promise<T> {
  const object = nameOf(stub);
  keep(object);
  return objects.using(object, (instance) => {
    const { ctx } = instance as unknown as { ctx: { storage: Storage } };
    open(object, ctx.storage);
    return work(instance as never, ctx as never);
  });
}

/** Un objet où aucun test n'est entré quitte la mémoire de lui-même, dès que plus rien ne s'en sert. */
export async function evictDurableObject(stub: object): Promise<void> {
  const object = nameOf(stub);
  kept.get(object)?.();
  kept.delete(object);
}

export async function runDurableObjectAlarm(stub: object): Promise<boolean> {
  const object = nameOf(stub);
  if (dueOf(object) === null) return false;
  await objects.ring(object);
  return true;
}

/** Les objets de cette classe où quelque chose est écrit. */
export async function listDurableObjectIds(namespace: { idFromName: (name: string) => string }): Promise<string[]> {
  return written.all().map(({ object }) => String(object)).filter((object) => object.startsWith(namespace.idFromName("")));
}

/** Efface tout ce que gardent les objets. Les contenus, eux, ont chacun leur clé : ils ne gênent personne. */
export async function reset(): Promise<void> {
  for (const release of kept.values()) release();
  kept.clear();
  database.exec("DELETE FROM records; DELETE FROM alarms");
}

export function createExecutionContext() {
  const waited: Promise<unknown>[] = [];
  return { waited, waitUntil: (work: Promise<unknown>) => void waited.push(work) };
}

export async function waitOnExecutionContext(context: ReturnType<typeof createExecutionContext>): Promise<void> {
  await Promise.all(context.waited);
}
