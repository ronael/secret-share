/** Ce que le tableau de bord conclut, et ce qu'il dit quand une réponse manque, tarde ou date. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type CheckWords, checkLine } from "../../../src/dashboard/client/app/check-lines";
import { createBoardStore } from "../../../src/dashboard/client/app/store";
import { type BoardCheck, orderChecks, verdictOf } from "../../../src/dashboard/client/app/verdict";
import { askGithub, askWorker } from "../../../src/dashboard/client/core/http";
import { canRetry, type Problem, SourceError } from "../../../src/dashboard/client/core/problem";
import { createSource } from "../../../src/dashboard/client/core/source";
import { createActivityStore } from "../../../src/dashboard/client/features/activity/store";
import type { RepositoryState } from "../../../src/dashboard/client/features/health/ports";
import { createHealthStore } from "../../../src/dashboard/client/features/health/store";
import { projectConfig } from "../../../src/project/config";
import { NO_ENDINGS } from "../../../src/shared/daily-totals";
import { lastUtcDays } from "../../../src/shared/day";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const NOW = Date.UTC(2026, 11, 23, 12);
const NETWORK: Problem = { name: "network" };

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("verdict", () => {
  const FINE: readonly BoardCheck[] = [
    { name: "site", state: "fine" },
    { name: "integrity", state: "fine", at: NOW },
    { name: "tests", state: "fine" },
    { name: "budget", state: "fine", share: 0 },
    { name: "usage", state: "fine" },
  ];
  /** Tout va bien, sauf ces points-là. */
  const except = (...others: BoardCheck[]) => [...FINE.filter(({ name }) => !others.some((other) => other.name === name)), ...others];
  const said = (...others: BoardCheck[]) => verdictOf(except(...others), false).name;

  it("dit que tout va bien seulement quand tout a répondu", () => {
    expect(said()).toBe("fine");
    expect(said({ name: "usage", state: "later" })).toBe("fine");
    expect(said({ name: "tests", state: "unknown" })).toBe("partial");
    expect(said({ name: "tests", state: "pending" }, { name: "site", state: "unknown" })).toBe("checking");
    expect(verdictOf([{ name: "site", state: "unknown" }, { name: "budget", state: "unknown" }], false).name).toBe("unreachable");
  });

  it("ne s'inquiète pas d'un site jamais mis en ligne", () => {
    expect(said({ name: "integrity", state: "later", online: false }, { name: "site", state: "later" })).toBe("offline");
    expect(said({ name: "integrity", state: "later", online: true })).toBe("fine");
  });

  it("met en tête le problème le plus pressant, même si des réponses manquent", () => {
    const down: BoardCheck = { name: "site", state: "problem", status: 503 };
    const altered: BoardCheck = { name: "integrity", state: "problem", kind: "failed", at: NOW, url: "" };
    const full: BoardCheck = { name: "budget", state: "problem", kind: "reached", budget: "creations", used: 1, when: "today" };
    const late: BoardCheck = { name: "integrity", state: "problem", kind: "late", at: null };
    const checks = except({ name: "tests", state: "pending" }, full, altered, down);
    expect(verdictOf(checks, false)).toEqual({ name: "problem", worst: down, others: 2, rest: "pending" });
    expect(orderChecks(checks).slice(0, 3)).toEqual([down, altered, full]);
    expect(orderChecks(except(late, full)).slice(0, 2)).toEqual([full, late]);
  });

  it("ne dit que le reste va bien qu'après l'avoir vérifié", () => {
    const down: BoardCheck = { name: "site", state: "problem", status: null };
    expect(verdictOf(except(down), false)).toMatchObject({ others: 0, rest: "fine" });
    expect(verdictOf(except(down, { name: "usage", state: "unknown" }), false)).toMatchObject({ others: 0, rest: "unknown" });
  });

  it("demande d'abord de se reconnecter quand la session a expiré", () => {
    expect(verdictOf(except({ name: "site", state: "problem", status: null }), true).name).toBe("session");
  });
});

describe("donnée demandée à distance", () => {
  /** Une source qui donne ces réponses, l'une après l'autre. */
  function scripted(options: { restMs?: number }, ...answers: (number | Problem)[]) {
    let asked = 0;
    const source = createSource<number>({
      load() {
        const answer = answers[asked++] ?? NETWORK;
        return typeof answer === "number" ? Promise.resolve(answer) : Promise.reject(new SourceError(answer));
      },
      everyMs: 5 * MINUTE_MS,
      ...options,
    });
    return { source, asked: () => asked };
  }

  it("garde la dernière valeur quand une demande échoue, puis dit qu'elle ne vaut plus rien", async () => {
    const { source } = scripted({}, 42);
    expect(source.state.get()).toEqual({ value: undefined, at: null, loading: false, problem: null, outdated: false });
    await source.refresh();
    expect(source.state.get()).toEqual({ value: 42, at: NOW, loading: false, problem: null, outdated: false });
    vi.setSystemTime(NOW + 10 * MINUTE_MS);
    await source.refresh();
    expect(source.state.get()).toEqual({ value: 42, at: NOW, loading: false, problem: NETWORK, outdated: false });
    vi.setSystemTime(NOW + 26 * MINUTE_MS);
    await source.refresh();
    expect(source.state.get()).toMatchObject({ value: 42, outdated: true });
  });

  it("partage une demande en cours, et recommence plus tôt après un échec", async () => {
    const { source, asked } = scripted({}, NETWORK, 1);
    expect(source.isDue()).toBe(true);
    const both = [source.refresh(), source.refresh()];
    expect(source.isDue()).toBe(false);
    await Promise.all(both);
    expect(asked()).toBe(1);
    expect(source.isDue()).toBe(false);
    vi.setSystemTime(NOW + MINUTE_MS);
    expect(source.isDue()).toBe(true);
    await source.refresh();
    vi.setSystemTime(NOW + 2 * MINUTE_MS);
    expect(source.isDue()).toBe(false);
    vi.setSystemTime(NOW + 6 * MINUTE_MS);
    expect(source.isDue()).toBe(true);
  });

  it("ne redemande ni trop tôt, ni avant l'heure donnée par le serveur", async () => {
    const until = NOW + 30 * MINUTE_MS;
    const { source, asked } = scripted({ restMs: 5 * MINUTE_MS }, 1, { name: "limited", until }, 2);
    await source.refresh();
    await source.refresh();
    expect(asked()).toBe(1);
    vi.setSystemTime(NOW + 5 * MINUTE_MS);
    await source.refresh();
    vi.setSystemTime(until - 1);
    await source.refresh();
    expect([asked(), source.isDue()]).toEqual([2, false]);
    vi.setSystemTime(until);
    expect(source.isDue()).toBe(true);
    await source.refresh();
    expect(source.state.get()).toMatchObject({ value: 2, problem: null });
  });
});

describe("réponses refusées", () => {
  function answering(response: Response | Error): RequestInit[] {
    const requests: RequestInit[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      requests.push(init);
      return response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
    });
    return requests;
  }
  const problemWith = (asked: Promise<unknown>) =>
    asked.then(
      () => null,
      (error: unknown) => (error instanceof SourceError ? error.problem : error),
    );

  it("reconnaissent une session expirée, qu'Access réponde 401 ou redirige", async () => {
    const requests = answering(Response.json({}, { status: 401 }));
    expect(await problemWith(askWorker("/api/totals"))).toEqual({ name: "session" });
    expect(requests[0]).toMatchObject({ redirect: "manual", credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" } });
    answering({ type: "opaqueredirect", status: 0, ok: false } as Response);
    expect(await problemWith(askWorker("/api/totals"))).toEqual({ name: "session" });
  });

  it("distinguent un réseau coupé, une erreur et une page à la place du JSON", async () => {
    answering(new TypeError("Failed to fetch"));
    expect(await problemWith(askWorker("/api/site"))).toEqual(NETWORK);
    answering(Response.json({ error: "unavailable" }, { status: 503 }));
    expect(await problemWith(askWorker("/api/site"))).toEqual({ name: "refused", status: 503 });
    answering(new Response("<!doctype html>"));
    expect(await problemWith(askWorker("/api/site"))).toEqual(NETWORK);
  });

  it("retiennent quand GitHub acceptera de nouveau de répondre", async () => {
    const reset = NOW / 1000 + 1500;
    const headers = { "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": String(reset) };
    answering(Response.json({}, { status: 403, headers }));
    expect(await problemWith(askGithub("/repos/a/b"))).toEqual({ name: "limited", until: reset * 1000 });
    // La soixantième demande de l'heure est encore servie.
    answering(Response.json({ ok: true }, { headers }));
    expect(await askGithub("/repos/a/b")).toEqual({ ok: true });
  });

  it("ne proposent de réessayer que si cela peut servir", () => {
    expect(canRetry(NETWORK)).toBe(true);
    expect(canRetry({ name: "refused", status: 500 })).toBe(true);
    expect(canRetry({ name: "session" })).toBe(false);
    expect(canRetry({ name: "limited", until: 0 })).toBe(false);
  });
});

describe("tableau assemblé", () => {
  const ONLINE_SINCE = NOW - 9 * DAY_MS;
  const REPOSITORY: RepositoryState = {
    deployment: { at: ONLINE_SINCE, commit: "c0ffee", waiting: 0, compareUrl: "" },
    onlineSince: ONLINE_SINCE,
    checks: [{ at: NOW - 6 * 60 * MINUTE_MS, passed: true, url: "" }],
    tests: { at: ONLINE_SINCE, passed: true, url: "" },
  };

  /** Un tableau dont on peut couper le réseau, et arrêter le site. */
  function board() {
    const world: { problem: Problem | null; answers: boolean } = { problem: null, answers: true };
    const answer = <T>(value: T): Promise<T> => (world.problem === null ? Promise.resolve(value) : Promise.reject(new SourceError(world.problem)));
    const activity = createActivityStore({
      read: (count) => answer(lastUtcDays(Date.now(), count).map((day) => ({ day, totals: { creations: 10, bytes: 0, endings: NO_ENDINGS } }))),
    });
    const health = createHealthStore({ probe: () => answer({ answers: world.answers, status: 200 }) }, { read: () => answer(REPOSITORY) });
    return { world, store: createBoardStore(activity, health) };
  }
  const states = (checks: readonly BoardCheck[]) => Object.fromEntries(checks.map(({ name, state }) => [name, state]));

  it("passe de l'attente au verdict", async () => {
    const { store } = board();
    expect(store.get()).toMatchObject({ verdict: { name: "checking" }, updatedAt: null, stale: false });
    expect(await store.refresh()).toBe(true);
    expect(store.get()).toMatchObject({ verdict: { name: "fine" }, updatedAt: NOW, stale: false });
  });

  it("garde les chiffres quand le réseau se coupe, puis cesse de dire que tout va bien", async () => {
    const { world, store } = board();
    await store.refresh();
    world.problem = NETWORK;
    vi.setSystemTime(NOW + 2 * MINUTE_MS);
    expect(await store.refresh()).toBe(false);
    expect(store.get()).toMatchObject({ verdict: { name: "fine" }, updatedAt: NOW, stale: true });
    vi.setSystemTime(NOW + 10 * MINUTE_MS);
    await store.refresh();
    // Les tests et le contrôle, relus quatre fois par heure, restent crédibles plus longtemps que le site.
    expect(store.get().verdict.name).toBe("partial");
    expect(states(store.get().checks)).toEqual({ site: "unknown", budget: "unknown", usage: "unknown", integrity: "fine", tests: "fine" });
  });

  it("ne laisse pas une panne de réseau effacer un problème connu", async () => {
    const { world, store } = board();
    world.answers = false;
    await store.refresh();
    expect(store.get().verdict).toMatchObject({ name: "problem", worst: { name: "site" }, others: 0 });
    world.problem = NETWORK;
    vi.setSystemTime(NOW + 30 * MINUTE_MS);
    await store.refresh();
    expect(store.get().verdict).toMatchObject({ name: "problem", worst: { name: "site" } });
  });

  it("dit que la session a expiré, chiffres affichés ou non", async () => {
    const { world, store } = board();
    world.problem = { name: "session" };
    await store.refresh();
    expect(store.get()).toMatchObject({ verdict: { name: "session" }, updatedAt: null });
  });

  it("ne redemande de lui-même que ce qui a vieilli", async () => {
    const { store } = board();
    await store.refresh();
    const before = store.get();
    store.refreshDue();
    expect(store.get()).toBe(before);
    vi.setSystemTime(NOW + MINUTE_MS);
    store.refreshDue();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get().updatedAt).toBe(NOW + MINUTE_MS);
  });
});

describe("points mis en mots", () => {
  const words: CheckWords = { activity: () => ({ label: "a" }), health: () => ({ label: "h", link: "voir" }) };

  it("mènent là où un problème se comprend, et nulle part ailleurs", () => {
    const line = (check: BoardCheck) => checkLine(check, words).link?.href;
    expect(line({ name: "site", state: "problem", status: 500 })).toBe(`https://${projectConfig.domain}/`);
    expect(line({ name: "tests", state: "problem", url: "https://example.test/1" })).toBe("https://example.test/1");
    expect(line({ name: "integrity", state: "problem", kind: "late", at: null })).toBe(`${projectConfig.sourceUrl}/actions/workflows/${projectConfig.evidence.dailyCheck}`);
    expect(line({ name: "contact", state: "problem", expires: 0 })).toBeUndefined();
    expect(line({ name: "site", state: "fine" })).toBeUndefined();
  });

  it("ont chacun leur nom, même quand les deux plafonds sont atteints", () => {
    const full = (budget: "creations" | "bytes"): BoardCheck => ({ name: "budget", state: "problem", kind: "reached", budget, used: 0, when: "today" });
    const ids = [full("creations"), full("bytes"), { name: "usage", state: "fine" } as const].map((check) => checkLine(check, words).id);
    expect(new Set(ids).size).toBe(3);
  });
});
