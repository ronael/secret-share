/**
 * Le voyant du service, face à un serveur qui répond, tarde, se tait ou tombe en panne. Il n'est vert que
 * sur une réponse, et une réponse récente : dans le doute, il dit qu'il ne sait pas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiErrorCode } from "../../src/client/core/http";
import { HttpServiceDesk } from "../../src/client/features/service/adapters/http-service-desk";
import { createServiceStore, type ServiceStatus, toneOf } from "../../src/client/features/service/store";
import type { ServiceState } from "../../src/shared/protocol";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

/** Un serveur qui répond ce qu'on lui a dit, au bout de `delay` ; rend le nombre de questions reçues. */
function server(answer: ServiceState | ApiErrorCode, delay = 0) {
  const heard = { questions: 0, answer, delay };
  const state = async (): Promise<ServiceState> => {
    heard.questions += 1;
    const said = heard.answer;
    await new Promise((resolve) => setTimeout(resolve, heard.delay));
    if (said === "ready" || said === "limited" || said === "full") return said;
    throw new ApiError(said, 503);
  };
  return { heard, store: createServiceStore({ state }) };
}

/** Tout ce que le voyant a montré, dans l'ordre. */
function watched(store: ReturnType<typeof createServiceStore>): ServiceStatus[] {
  const seen = [store.get()];
  store.subscribe((status) => seen.push(status));
  return seen;
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 29, 10) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("voyant du service", () => {
  it("reste éteint jusqu'à la réponse, et dit qu'il vérifie si elle tarde", async () => {
    const quick = server("ready", 699);
    const seen = watched(quick.store);
    void quick.store.look();
    await vi.advanceTimersByTimeAsync(699);
    expect(seen).toEqual(["silent", "ready"]);

    const slow = server("ready", 701);
    const waited = watched(slow.store);
    void slow.store.look();
    await vi.advanceTimersByTimeAsync(701);
    expect(waited).toEqual(["silent", "checking", "ready"]);
  });

  it("n'est vert que si le serveur dit que tout passe, et gris quand on n'en sait rien", async () => {
    const said: [ServiceState | ApiErrorCode, ServiceStatus, string][] = [
      ["ready", "ready", "good"],
      ["limited", "limited", "bad"],
      ["full", "full", "bad"],
      ["unavailable", "server", "bad"],
      ["quota", "quota", "bad"],
      // Rien n'est revenu, ou le pare-feu a refusé cette connexion : le service marche peut-être très bien.
      ["network", "network", "unknown"],
      ["blocked", "blocked", "unknown"],
      ["throttled", "throttled", "unknown"],
    ];
    for (const [answer, status, tone] of said) {
      const { store } = server(answer);
      void store.look();
      await vi.advanceTimersByTimeAsync(0);
      expect([store.get(), toneOf(store.get())], answer).toEqual([status, tone]);
    }
    expect([toneOf("silent"), toneOf("checking")]).toEqual(["unknown", "unknown"]);
  });

  it.each(["ready", "limited", "full"] as const)("ne redemande « %s » qu'au bout de cinq minutes : chaque question entame le quota du jour", async (state) => {
    const { heard, store } = server(state);
    void store.look();
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS - 1);
    void store.look();
    expect(heard.questions).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    void store.look();
    expect(heard.questions).toBe(2);
  });

  it("redemande dès minuit UTC, quand les compteurs du jour repartent de zéro", async () => {
    vi.setSystemTime(Date.UTC(2026, 11, 31, 23, 58));
    const { heard, store } = server("full");
    void store.look();
    await vi.advanceTimersByTimeAsync(2 * MINUTE_MS - 1);
    void store.look();
    heard.answer = "ready";
    expect(heard.questions).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    void store.look();
    await vi.advanceTimersByTimeAsync(0);
    expect([store.get(), heard.questions]).toEqual(["ready", 2]);
  });

  it("redemande presque aussitôt après une panne, et dit la reprise", async () => {
    const { heard, store } = server("unavailable");
    void store.look();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get()).toBe("server");
    // Un second voyant, à l'écran au même moment, ne repose pas la même question.
    void store.look();
    expect(heard.questions).toBe(1);
    heard.answer = "ready";
    await vi.advanceTimersByTimeAsync(3 * SECOND_MS);
    void store.look();
    await vi.advanceTimersByTimeAsync(0);
    expect([store.get(), heard.questions]).toEqual(["ready", 2]);
  });

  it("ne pose qu'une question à la fois, et garde ce qu'il montre en la reposant", async () => {
    const { heard, store } = server("ready", 2 * SECOND_MS);
    void store.look();
    void store.look();
    await vi.advanceTimersByTimeAsync(2 * SECOND_MS);
    expect(heard.questions).toBe(1);
    const seen = watched(store);
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
    void store.look();
    await vi.advanceTimersByTimeAsync(2 * SECOND_MS);
    expect([heard.questions, seen]).toEqual([2, ["ready"]]);
  });

  it("perd son vert dès qu'une question reste sans réponse, même si la précédente date à peine", async () => {
    const lost: [ApiErrorCode, ServiceStatus][] = [
      ["network", "network"],
      ["unavailable", "server"],
    ];
    for (const [answer, status] of lost) {
      const { heard, store } = server("ready");
      void store.look();
      await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);
      expect(store.get()).toBe("ready");
      heard.answer = answer;
      void store.look();
      await vi.advanceTimersByTimeAsync(0);
      expect(store.get(), answer).toBe(status);
    }
  });

  it("s'éteint avant de redemander quand on retrouve un onglet oublié : sa réponse ne vaut plus rien", async () => {
    const { heard, store } = server("ready", 100);
    void store.look();
    await vi.advanceTimersByTimeAsync(100);
    const seen = watched(store);
    await vi.advanceTimersByTimeAsync(10 * MINUTE_MS + 1);
    heard.answer = "network";
    void store.look();
    expect(store.get()).toBe("silent");
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual(["ready", "silent", "network"]);
  });

  it("ne reste pas vert à côté d'une création qui vient d'échouer", async () => {
    const { heard, store } = server("ready", 100);
    void store.look();
    await vi.advanceTimersByTimeAsync(100);
    heard.answer = "full";
    void store.doubt();
    expect(store.get()).toBe("silent");
    await vi.advanceTimersByTimeAsync(100);
    expect([store.get(), heard.questions]).toEqual(["full", 2]);
  });
});

describe("question du voyant", () => {
  const replies = (body: unknown, status = 200) => {
    const fetched = vi.fn<typeof fetch>(async () => Response.json(body, { status }));
    vi.stubGlobal("fetch", fetched);
    return fetched;
  };

  it("se pose sans rien dire de la page, et se lit sans rien supposer", async () => {
    const fetched = replies({ state: "limited" });
    expect(await new HttpServiceDesk().state()).toBe("limited");
    const [path, init] = fetched.mock.calls[0] ?? [];
    expect([path, init?.method, init?.headers, init?.body]).toEqual(["/api/service", "GET", undefined, undefined]);
    // Une réponse que cette page ne connaît pas ne veut pas dire que tout va bien, ni que tout va mal.
    for (const body of [{ state: "great" }, { state: null }, {}, null, "ready"]) {
      replies(body);
      await expect(new HttpServiceDesk().state(), JSON.stringify(body)).rejects.toMatchObject({ code: "network" });
    }
    replies({ error: "unavailable" }, 503);
    await expect(new HttpServiceDesk().state()).rejects.toMatchObject({ code: "unavailable" });
  });

  it("n'attend pas plus de dix secondes un serveur qui ne répond pas", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    vi.stubGlobal("fetch", () => Promise.reject(new DOMException("trop long", "TimeoutError")));
    await expect(new HttpServiceDesk().state()).rejects.toMatchObject({ code: "network" });
    expect(timeout.mock.calls).toEqual([[10_000]]);
  });
});
