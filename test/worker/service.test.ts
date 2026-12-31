/**
 * L'adresse que demande le voyant de la page : le service peut-il recevoir un secret, là, maintenant ? Il ne
 * répond oui que si tout ce qu'il faut pour en créer un a répondu, et la question ne laisse aucune trace.
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectConfig } from "../../src/project/config";
import { DAY_MS, utcDay } from "../../src/shared/day";
import { FILE_CIPHERTEXT_MAX_BYTES } from "../../src/shared/layout";
import type { ServiceState } from "../../src/shared/protocol";
import { countedBytes, type DailyLimits, USAGE_KEY } from "../../src/worker/daily-budget";
import { createWorker } from "../../src/worker/index";
import { dailyBudget } from "../../src/worker/objects";
import { call, type CallInit, createTextSecret, footprint, NOTHING, REMOTE } from "./support";

const daily: DailyLimits = projectConfig.limits.daily;

/** Un Worker neuf, qui ne retient encore aucune réponse. */
const fresh = (limits = daily, creation: "public" | "private" = "public") => createWorker({ creation, daily: limits });
/** La question de la page : une lecture, donc sans en-tête Origin. */
const ask = (init: CallInit = {}) => call("/api/service", { worker: fresh(), origin: null, ...init });
const answer = async (init: CallInit = {}) => (await ask(init)).json();

const silent = () => Promise.reject(new Error("ne répond pas"));
const SILENT_STORAGE = { BLOBS: { head: silent } };
const SILENT_COUNTER = { DAILY_BUDGET: { idFromName: String, get: () => ({ serviceState: silent }) } };

afterEach(() => void vi.useRealTimers());

describe("disponibilité du service", () => {
  it("se demande sans jeton ni identifiant, même là où la création est réservée", async () => {
    const { response, json } = await ask({ base: REMOTE });
    expect([response.status, json()]).toEqual([200, { state: "ready" }]);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await answer({ base: REMOTE, worker: fresh(daily, "private") })).toEqual({ state: "ready" });
  });

  it("dit la même chose que le compteur du jour, au secret et à l'octet près", async () => {
    const largest = countedBytes(FILE_CIPHERTEXT_MAX_BYTES);
    for (const [used, state, text, file] of [
      [{ creations: daily.creations - 1, bytes: 0 }, "ready", true, true],
      [{ creations: daily.creations, bytes: 0 }, "full", "daily-limit", "daily-limit"],
      [{ creations: 1, bytes: daily.bytes - largest }, "ready", true, true],
      [{ creations: 1, bytes: daily.bytes - largest + 1 }, "limited", true, "daily-limit"],
    ] as const) {
      const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName(JSON.stringify(used)));
      const begin = () => runInDurableObject(budget, (_budget, { storage }) => storage.kv.put(USAGE_KEY, { requests: 0, ...used }));
      await begin();
      const said = await budget.serviceState(daily);
      const forText = await budget.reserve(0, daily);
      await begin();
      const forFile = await budget.reserve(FILE_CIPHERTEXT_MAX_BYTES, daily);
      expect([said, forText, forFile], JSON.stringify(used)).toEqual([state, text, file]);
    }
  });

  it("distingue un jour où les gros fichiers ne passent plus, et la journée pleine", async () => {
    expect(await answer({ worker: fresh({ ...daily, bytes: 0 }) })).toEqual({ state: "limited" });
    expect(await answer({ worker: fresh({ ...daily, creations: 0 }) })).toEqual({ state: "full" });
  });

  it("n'écrit rien et ne compte rien, ni la question, ni la panne qu'elle découvre", async () => {
    // Un jour où personne n'a encore rien fait : le moindre compte s'y verrait.
    const tomorrow = Date.now() + DAY_MS;
    vi.useFakeTimers({ toFake: ["Date"], now: tomorrow });
    expect(await answer()).toEqual({ state: "ready" });
    for (const bindings of [SILENT_STORAGE, SILENT_COUNTER]) {
      const { response, json } = await ask({ bindings });
      expect([response.status, json()]).toEqual([503, { error: "unavailable" }]);
    }
    expect(await footprint(dailyBudget(env, utcDay(tomorrow)))).toEqual(NOTHING);
  });

  it("ne réveille pas le compteur du jour à chaque question d'un robot, mais ne retient jamais une panne", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    let reads = 0;
    const serviceState = async () => {
      reads += 1;
      return "ready" as const;
    };
    const bindings = { DAILY_BUDGET: { idFromName: String, get: () => ({ serviceState }) } };
    const worker = fresh();
    expect((await ask({ worker, bindings: SILENT_STORAGE })).response.status).toBe(503);
    for (const [wait, read] of [[0, 1], [9_999, 1], [1, 2]] as const) {
      vi.setSystemTime(Date.now() + wait);
      for (let time = 0; time < 5; time++) expect(await answer({ worker, bindings })).toEqual({ state: "ready" });
      expect(reads).toBe(read);
    }
  });

  it("oublie à minuit UTC ce qu'il savait de la veille", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2036-05-01T23:59:55Z") });
    const serviceState = vi.fn<() => Promise<ServiceState>>(async () => (Date.now() < Date.parse("2036-05-02T00:00:00Z") ? "full" : "ready"));
    const init = { worker: fresh(), bindings: { DAILY_BUDGET: { idFromName: String, get: () => ({ serviceState }) } } };
    expect(await answer(init)).toEqual({ state: "full" });
    vi.setSystemTime(Date.parse("2036-05-01T23:59:59.999Z"));
    expect(await answer(init)).toEqual({ state: "full" });
    expect(serviceState).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.parse("2036-05-02T00:00:00Z"));
    expect(await answer(init)).toEqual({ state: "ready" });
  });

  it("ne dit rien d'un secret qu'on lui désigne", async () => {
    const { id } = await createTextSecret("peu importe");
    expect(await answer({ id })).toEqual({ state: "ready" });
  });
});
