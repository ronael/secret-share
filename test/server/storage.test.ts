/** Ce que le service garde quand le disque lui manque, et ce qu'il finit par effacer. */
import { mkdtempSync, rmSync } from "node:fs";
import { readdir, utimes } from "node:fs/promises";
import type { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { FileBucket } from "../../src/server/files";
import { ObjectHost } from "../../src/server/objects";

const DAY_MS = 24 * 60 * 60 * 1000;

function newFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "donnees-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

interface Storage {
  readonly kv: { get: (key: string) => unknown; put: (key: string, value: unknown) => void };
  readonly setAlarm: (due: number) => Promise<void>;
}

/** Ce qu'ont fait les objets d'essai. */
const done = { acted: [] as string[], rings: 0 };

/** Un objet d'essai : il note ce qu'on lui dit, puis agit une fois sa note sur le disque. */
class Notebook {
  constructor(private readonly ctx: { storage: Storage }) {}

  async note(text: string): Promise<string> {
    this.ctx.storage.kv.put("note", text);
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    done.acted.push(text);
    return text;
  }

  read(): unknown {
    return this.ctx.storage.kv.get("note");
  }

  alarm(): void {
    done.rings++;
    if (this.read() === "en panne") throw new TypeError("panne");
  }
}

function openNotebooks() {
  const host = new ObjectHost(join(newFolder(), "objects.sqlite"), {});
  onTestFinished(() => host.close());
  const notebooks = host.namespace("Notebook", Notebook) as { idFromName: (name: string) => string; get: (id: string) => Notebook };
  return { host, notebook: (name: string) => notebooks.get(notebooks.idFromName(name)) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Object.assign(done, { acted: [], rings: 0 });
});

it("fait échouer tout appel dont l'écriture se perd, avant qu'il n'agisse, et garde ce qui était écrit", async () => {
  const { host, notebook } = openNotebooks();
  await notebook("a").note("gardé");

  const { database } = host as unknown as { database: DatabaseSync };
  const exec = database.exec.bind(database);
  const full = vi.spyOn(database, "exec").mockImplementation((sql) => {
    if (sql === "COMMIT") throw new Error("disque plein");
    exec(sql);
  });
  // Écrites au même instant, ces deux notes partagent la même transaction.
  const lost = await Promise.allSettled([notebook("a").note("perdu"), notebook("b").note("perdu")]);
  full.mockRestore();

  expect(lost.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
  expect(done.acted).toEqual(["gardé"]);
  expect(await notebook("a").read()).toBe("gardé");
  expect(await notebook("b").note("repris")).toBe("repris");
});

it("refait sonner une minute plus tard l'alarme qui échoue, sans retenir les autres", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const logged = vi.spyOn(console, "error").mockReturnValue();
  const { host, notebook } = openNotebooks();
  await notebook("a").note("en panne");
  await notebook("b").note("bien");
  const ringsAfter = async (ms: number) => {
    vi.setSystemTime(Date.now() + ms);
    await host.ringDueAlarms();
    return done.rings;
  };

  expect(await ringsAfter(0)).toBe(0);
  expect(await ringsAfter(1000)).toBe(2);
  expect(logged.mock.calls).toEqual([["Alarme en échec", "TypeError"]]);
  expect(await ringsAfter(59_000)).toBe(2);
  expect(await ringsAfter(1000)).toBe(3);
});

it("efface les contenus que plus rien ne désigne à l'âge fixé pour R2, et pas avant", async () => {
  const folder = newFolder();
  const bucket = new FileBucket(folder);
  await bucket.prepare();
  for (const [key, days] of [["t/oublié", 9], ["t/attendu", 7]] as const) {
    await bucket.put(key, new Uint8Array(1));
    const then = new Date(Date.now() - days * DAY_MS);
    await utimes(join(folder, "contents", encodeURIComponent(key)), then, then);
  }
  await bucket.sweep();
  expect(await readdir(join(folder, "contents"))).toEqual([encodeURIComponent("t/attendu")]);
});
