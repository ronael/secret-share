/**
 * Les requêtes du jour : comptées à peu près, sans rien de qui les fait, et ménagées quand elles s'accumulent. Au bout
 * de ce que permet l'offre de Cloudflare, plus rien ne s'ouvre jusqu'à minuit UTC.
 */
import { createExecutionContext, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerToken, deriveSecretKeys, newMasterSecret, ownerToken } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { NO_ACTIVITY } from "../../src/shared/daily-totals";
import { DAY_MS } from "../../src/shared/day";
import { ANSWER_BYTES, ENCRYPTED_RECORD_BYTES } from "../../src/shared/layout";
import { type CreatedResponse, newSecretId, SECRET_ID_HEADER } from "../../src/shared/protocol";
import { DailyCalls } from "../../src/worker/calls";
import { DailyBudget, USAGE_KEY } from "../../src/worker/daily-budget";
import worker, { createWorker } from "../../src/worker/index";
import { dailyBudget } from "../../src/worker/objects";
import { SecretBox } from "../../src/worker/secret-box";
import { afterAnswers } from "./after-answers";
import {
  call,
  type CallInit,
  confirmReceived,
  createRequest,
  createTextSecret,
  LOCAL,
  openSecret,
  postJson,
  randomToken,
  readOnce,
  type StoredRequest,
  stubFor,
} from "./support";

const { daily } = projectConfig.limits;

afterEach(() => void vi.useRealTimers());

/** Il est cette heure-là, un jour où personne n'a encore rien fait. */
let days = 0;
function at(time: string): void {
  days += 1;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(`2036-03-${String(days).padStart(2, "0")}T${time}:00Z`) });
}

/** Toutes les requêtes sont tirées au sort, ou aucune. */
const drawing = (drawn: boolean) => vi.mocked(DailyCalls.prototype.isDrawn).mockReturnValue(drawn);

/** Fait comme si la journée avait déjà vu passer tant de requêtes. */
const seen = (calls: number, budget = dailyBudget(env)) =>
  runInDurableObject(budget, (_budget, { storage }) => storage.kv.put(USAGE_KEY, { creations: 0, requests: 0, bytes: 0, calls }));

const records = () => runInDurableObject(dailyBudget(env), (_budget, { storage }) => [...storage.kv.list()]);

/** Un Worker qui ne sait encore rien du jour, et le compteur auquel il pose sa question. */
const asking = (waitingPause: () => Promise<number | null>) => ({
  worker: createWorker({ creation: "public", daily }),
  bindings: { DAILY_BUDGET: { idFromName: String, get: () => ({ waitingPause }) } },
});

/** Compte dès maintenant les requêtes que reçoivent les objets : chaque appel, du Worker ou d'un autre objet, et chaque alarme. */
function objectRequests(): () => number {
  const ofBoxes = ["createText", "createFile", "beginPart", "recordPart", "completeFile", "status", "open", "authorizeDownload", "received", "createRequest", "alarm"] as const;
  const ofCounter = ["reserve", "reserveRequest", "receive", "countEnding"] as const;
  const spies = [...ofBoxes.map((name) => vi.spyOn(SecretBox.prototype, name)), ...ofCounter.map((name) => vi.spyOn(DailyBudget.prototype, name))];
  return () => spies.reduce((total, { mock }) => total + mock.calls.length, 0);
}

/** La page ou l'outil demande où en est la réponse, à un Worker qui ne sait encore rien du jour. */
async function collect(request: StoredRequest, init: CallInit = {}) {
  const { token } = await ownerToken(request.ownerKey);
  const { json } = await postJson("/api/request/collect", { token }, { id: request.id, worker: createWorker({ creation: "public", daily }), ...init });
  return json() as { state: string; pauseSeconds?: number };
}

describe("compte des requêtes du jour", () => {
  it("tire au sort une requête sur 250", () => {
    vi.mocked(DailyCalls.prototype.isDrawn).mockRestore();
    const random = vi.spyOn(crypto, "getRandomValues");
    const drawn = [0, 17_179_869, 17_179_870, 4_294_967_295].map((value) => {
      random.mockImplementationOnce((numbers) => (numbers as unknown as Uint32Array<ArrayBuffer>).fill(value) as unknown as typeof numbers);
      return new DailyCalls().isDrawn();
    });
    random.mockRestore();
    expect(drawn).toEqual([true, true, false, false]);
  });

  it("compte 250 requêtes pour chacune qui est tirée, même refusée, et n'en garde que le nombre", async () => {
    at("10:00");
    const ask = async () => [
      await call("/api/service", { origin: null }),
      await call("/api/inconnue"),
      await call("/404"),
      await call("/api/status", { id: newSecretId(), origin: null }),
    ];
    await ask();
    expect(await records()).toEqual([]);
    drawing(true);
    expect((await ask()).map(({ response }) => response.status)).toEqual([200, 404, 404, 200]);
    const { creations, requests, bytes } = NO_ACTIVITY;
    expect(await records()).toEqual([["usage", { creations, requests, bytes, checks: { creations, requests, bytes }, countries: {}, calls: 1_000 }]]);
    expect(await dailyBudget(env).totals()).toMatchObject({ creations: 0, calls: 1_000 });
  });

  it("ne change ni ne retarde la réponse quand le compteur ne répond pas", async () => {
    drawing(true);
    const counter = (countCalls: () => Promise<void>) => ({ DAILY_BUDGET: { idFromName: String, get: () => ({ countCalls }) } });
    const broken = counter(() => Promise.reject(new Error("compteur en panne")));
    expect((await call("/api/status", { id: newSecretId(), origin: null, bindings: broken })).json()).toEqual({ state: "gone" });
    // Un compteur qui ne répond jamais : le visiteur, lui, a déjà sa réponse.
    const request = new Request(`${LOCAL}/api/status`, { headers: { [SECRET_ID_HEADER]: newSecretId() } });
    const never: object = counter(() => new Promise(() => undefined));
    expect((await worker.fetch(request, { ...env, ...never }, createExecutionContext())).status).toBe(200);
  });

  it("n'écrit plus rien une fois le jour épuisé : il n'y a plus rien à en apprendre", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour épuisé"));
    await seen(99_750, budget);
    const put = await runInDurableObject(budget, (_budget, { storage }) => vi.spyOn(storage.kv, "put"));
    for (let time = 0; time < 5; time++) await budget.countCalls();
    expect(await budget.totals()).toMatchObject({ calls: 100_000 });
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("reprend une journée commencée par une version du service qui ne les comptait pas", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour de mise en ligne"));
    await runInDurableObject(budget, (_budget, { storage }) => storage.kv.put(USAGE_KEY, { creations: 4, requests: 0, bytes: 7 }));
    expect(await budget.totals()).not.toHaveProperty("calls");
    await budget.countCalls();
    expect(await budget.totals()).toMatchObject({ creations: 4, bytes: 7, calls: 250 });
  });
});

describe("requêtes que les Durable Objects reçoivent de plus que le Worker", () => {
  it("se comptent d'avance, à la création et à chaque morceau : Cloudflare en permet autant, à part", async () => {
    const toWorker = vi.spyOn(worker, "fetch");
    const toObjects = objectRequests();
    /** Celles du Worker, celles des objets, et ce que le compteur du jour ajoute de lui-même. */
    async function costOf(life: () => Promise<unknown>) {
      at("10:00");
      const day = dailyBudget(env);
      const [asked, received] = [toWorker.mock.calls.length, toObjects()];
      await life();
      await afterAnswers.done();
      return [toWorker.mock.calls.length - asked, toObjects() - received, (await day.totals())?.calls];
    }
    const alarmAfter = async (id: string, wait: number) => {
      vi.setSystemTime(Date.now() + wait * DAY_MS);
      expect(await runDurableObjectAlarm(stubFor(id))).toBe(true);
    };
    const look = (id: string) => call("/api/status", { id, origin: null });

    const read = await costOf(async () => {
      const secret = await createTextSecret("lu");
      await look(secret.id);
      await readOnce(secret);
      await alarmAfter(secret.id, 31);
    });
    const unread = await costOf(async () => {
      const { id } = await createTextSecret("jamais lu");
      await alarmAfter(id, 1);
      await alarmAfter(id, 31);
    });
    const file = await costOf(async () => {
      const { token, tokenHash } = await deriveSecretKeys(newMasterSecret());
      const { json } = await postJson("/api/new/file", { tokenHash, ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 });
      const { id } = json() as CreatedResponse;
      const headers = { "Content-Length": String(ENCRYPTED_RECORD_BYTES) };
      await call("/api/new/file/parts/1", { id, method: "PUT", headers, body: new Uint8Array(ENCRYPTED_RECORD_BYTES) });
      await call("/api/new/file/complete", { id, method: "POST" });
      await look(id);
      const reader = randomToken();
      await openSecret(id, token, reader);
      await call("/api/download", { id, headers: { Authorization: `Bearer ${reader}` } });
      expect((await confirmReceived(id, reader)).json()).toEqual({ erased: true });
      await alarmAfter(id, 31);
    });
    const request = await costOf(async () => {
      const { id } = await createRequest();
      await alarmAfter(id, 8);
      await alarmAfter(id, 31);
    });
    expect({ read, unread, file, request }).toEqual({ read: [4, 7, 4], unread: [1, 5, 4], file: [7, 12, 6], request: [1, 4, 4] });
  });
});

describe("quand les requêtes du jour s'épuisent", () => {
  it("ne crée plus rien à 90 %, et laisse finir un fichier commencé", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour chargé"));
    const answers = async () => [
      await budget.serviceState(daily),
      await budget.reserve(0, daily),
      await budget.reserve(ENCRYPTED_RECORD_BYTES, daily),
      await budget.reserveRequest(daily),
      await budget.receive(ENCRYPTED_RECORD_BYTES, daily),
    ];
    await seen(89_750, budget);
    expect(await answers()).toEqual(["ready", true, true, true, true]);
    await seen(90_000, budget);
    expect(await answers()).toEqual(["full", "daily-limit", "daily-limit", "daily-limit", true]);
  });

  it("ouvre encore ce qui attendait", async () => {
    at("15:00");
    const secret = await createTextSecret("parti avant la foule");
    await seen(90_000);
    const { response, json } = await postJson("/api/new/text", { tokenHash: secret.tokenHash, ttlSeconds: 3600, ciphertext: toBase64Url(new Uint8Array(65_564)) });
    expect([response.status, json()]).toEqual([503, { error: "daily-limit" }]);
    await readOnce(secret);
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "opened" });
  });
});

describe("pause conseillée à qui attend une réponse", () => {
  it.each([
    ["12:00", 19_750, null],
    ["12:00", 20_000, 300],
    ["12:00", 30_000, 900],
    ["12:00", 40_000, 3600],
    // Les mêmes requêtes, plus tard dans la journée : elle se calme.
    ["18:00", 40_000, 300],
    ["23:59", 39_750, null],
    // Avant quatre heures, trop tôt pour juger : le jour compte pour quatre heures.
    ["00:00", 6_500, null],
    ["00:00", 6_750, 300],
    ["04:00", 13_500, 3600],
  ])("à %s, après %i requêtes : %s", async (time, calls, pause) => {
    at(time);
    await seen(calls);
    expect(await dailyBudget(env).waitingPause()).toBe(pause);
  });

  it("n'accompagne que l'attente, et seulement un jour chargé", async () => {
    at("12:00");
    const request = await createRequest();
    const waiting = { state: "waiting", expiresAt: request.expiresAt, keyring: request.sealed.keyring };
    expect(await collect(request)).toEqual(waiting);
    await seen(40_000);
    expect(await collect(request)).toEqual({ ...waiting, pauseSeconds: 3600 });
    const answer = toBase64Url(new Uint8Array(ANSWER_BYTES));
    await postJson("/api/request/answer", { token: (await answerToken(request.requestKey)).token, answer }, { id: request.id });
    expect(await collect(request)).toEqual({ ...waiting, state: "answered", answer, expiresAt: expect.any(Number) });
  });

  it("ressert un quart d'heure, « rien à signaler » une minute, et pas après minuit UTC", async () => {
    at("23:44");
    const request = await createRequest();
    const said = vi.fn<() => Promise<number | null>>();
    const init = asking(said);
    said.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("compteur en panne")).mockResolvedValueOnce(300).mockResolvedValueOnce(3600).mockResolvedValue(900);
    for (const [wait, pause, questions] of [
      [0, undefined, 1],
      [59_999, undefined, 1],
      // La panne ne se retient pas plus longtemps.
      [1, undefined, 2],
      [59_999, undefined, 2],
      [1, 300, 3],
      // Il est minuit une minute avant la fin du quart d'heure, et tout repart de zéro.
      [839_999, 300, 3],
      [1, 3600, 4],
      [899_999, 3600, 4],
      [1, 900, 5],
    ] as const) {
      vi.setSystemTime(Date.now() + wait);
      for (let time = 0; time < 3; time++) expect((await collect(request, init)).pauseSeconds).toBe(pause);
      expect(said).toHaveBeenCalledTimes(questions);
    }
  });

  it("compte aussi cette question : c'est une requête de plus", async () => {
    at("12:00");
    const request = await createRequest();
    const init = { worker: createWorker({ creation: "public", daily }) };
    const counted = async () => {
      await collect(request, init);
      return (await dailyBudget(env).totals())?.calls;
    };
    drawing(true);
    // Quatre viennent de la demande elle-même, comptées d'avance.
    expect([await counted(), await counted()]).toEqual([504, 754]);
  });

  it("n'attend pas plus d'une seconde un compteur muet, et ne le demande qu'une fois à la fois", async () => {
    const request = await createRequest();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    const mute = vi.fn<() => Promise<never>>(() => new Promise(() => undefined));
    const init = asking(mute);
    let first: Awaited<ReturnType<typeof collect>> | null = null;
    const waiting = collect(request, init).then((reply) => (first = reply));
    while (mute.mock.calls.length === 0) await scheduler.wait(1);
    // Les autres n'attendent pas avec lui.
    expect((await collect(request, init)).state).toBe("waiting");
    vi.advanceTimersByTime(999);
    await scheduler.wait(20);
    expect([first, mute.mock.calls.length]).toEqual([null, 1]);
    vi.advanceTimersByTime(1);
    expect(await waiting).toEqual({ state: "waiting", expiresAt: request.expiresAt, keyring: request.sealed.keyring });
  }, 10_000);

  it("n'interroge pas le compteur quand la réponse est là", async () => {
    const request = await createRequest();
    await postJson("/api/request/answer", { token: (await answerToken(request.requestKey)).token, answer: toBase64Url(new Uint8Array(ANSWER_BYTES)) }, { id: request.id });
    const said = vi.fn<() => Promise<number>>(async () => 3600);
    expect(await collect(request, asking(said))).not.toHaveProperty("pauseSeconds");
    expect(said).not.toHaveBeenCalled();
  });

  it("laisse arriver la réponse quand le compteur ne se laisse même pas joindre", async () => {
    const request = await createRequest();
    const idFromName = () => {
      throw new Error("compteur injoignable");
    };
    expect(await collect(request, { bindings: { DAILY_BUDGET: { idFromName } } })).toEqual({ state: "waiting", expiresAt: request.expiresAt, keyring: request.sealed.keyring });
  });
});
