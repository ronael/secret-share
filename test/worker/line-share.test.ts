/**
 * Une seule connexion ne doit pas pouvoir fermer la création à tout le monde : quand le plafond du
 * jour approche, chacune n'a droit qu'à une part, et les autres créent encore.
 */
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { deriveSecretKeys, encryptText, newMasterSecret, newRequest } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { CHECK_HEADER } from "../../src/shared/daily-totals";
import { DAY_MS, nextUtcDay, utcDay } from "../../src/shared/day";
import { ENCRYPTED_RECORD_BYTES, expectedPartBytes, FILE_CIPHERTEXT_MAX_BYTES, partCountFor, TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import { countedBytes, type DailyBudget, type DailyRefusal, type DailyUsage, USAGE_KEY } from "../../src/worker/daily-budget";
import { createWorker } from "../../src/worker/index";
import { LINE_NUMBERS, lineNumber, TOR_NUMBERS } from "../../src/worker/line";
import { dailyBudget } from "../../src/worker/objects";
import { call, type CallInit, footprint, LOCAL, NOTHING, postJson, randomToken, REMOTE, storedRecord } from "./support";

const { daily, lineShares, linePartsBeyondShare, totalsDays } = projectConfig.limits;
const last = lineShares.at(-1)?.share ?? 0;

/** Deux connexions, chacune avec ce que permet la journée. */
const mine = { ...daily, line: 7 };
const other = { ...daily, line: 8 };

type Budget = DurableObjectStub<DailyBudget>;

/** Fait comme si la journée avait déjà pris tout cela. */
function fill(budget: Budget, used: Partial<DailyUsage> & { lines?: Uint16Array }) {
  return runInDurableObject(budget, (_budget, { storage }) => storage.kv.put(USAGE_KEY, { creations: 0, requests: 0, bytes: 0, ...used }));
}

const record = (budget: Budget) => runInDurableObject(budget, (_budget, { storage }) => storage.kv.get<DailyUsage & { lines?: Uint16Array }>(USAGE_KEY));

async function dayWith(name: string, used: Partial<DailyUsage>): Promise<Budget> {
  const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName(name));
  await fill(budget, used);
  return budget;
}

/** Ce que répond la journée à la même demande, faite tant de fois de suite. */
async function repeated(times: number, ask: () => Promise<true | DailyRefusal>): Promise<(true | DailyRefusal)[]> {
  const answers: (true | DailyRefusal)[] = [];
  for (let time = 0; time < times; time++) answers.push(await ask());
  return answers;
}

const accepted = (times: number) => Array<true>(times).fill(true);

describe("part de chaque connexion", () => {
  it.each(lineShares)("laisse $share places à une connexion dès que $from du plafond est pris, et de la place aux autres", async ({ from, share }) => {
    const budget = await dayWith(`rempli à ${from}`, { creations: daily.creations * from });
    expect(await repeated(share, () => budget.reserve(0, mine))).toEqual(accepted(share));
    const full = await record(budget);
    // Une demande de secret prend la même place qu'un secret. Refusée, elle n'écrit rien.
    expect([await budget.reserve(0, mine), await budget.reserveRequest(mine)]).toEqual(["line-limit", "line-limit"]);
    expect(await record(budget)).toEqual(full);
    expect(await budget.reserveRequest(other)).toBe(true);
  });

  it("laisse passer une autre connexion même à 99 % du plafond, puis plus personne", async () => {
    const budget = await dayWith("rempli à 99 %", { creations: daily.creations - last - 1 });
    expect(await repeated(last + 1, () => budget.reserve(0, mine))).toEqual([...accepted(last), "line-limit"]);
    expect([await budget.reserve(0, other), await budget.reserve(0, other)]).toEqual([true, "daily-limit"]);
  });

  it("n'accepte pas une création de plus quand elles arrivent toutes ensemble", async () => {
    const budget = await dayWith("rafale", { creations: daily.creations - 3 });
    const answers = await Promise.all(Array.from({ length: 12 }, (_, line) => budget.reserve(0, { ...daily, line })));
    expect(answers.filter((answer) => answer === true)).toHaveLength(3);
    expect(await record(budget)).toMatchObject({ creations: daily.creations });
  });

  it("ne compte rien par connexion tant qu'il reste de la place, ni quand la création est réservée", async () => {
    const roomy = await dayWith("peu remplie", { creations: daily.creations * 0.09 });
    const reserved = await dayWith("création réservée", { creations: daily.creations * 0.9 });
    expect([await roomy.reserve(0, mine), await reserved.reserve(0, daily)]).toEqual([true, true]);
    for (const budget of [roomy, reserved]) expect(await record(budget)).not.toHaveProperty("lines");
  });

  it("finit un fichier de 100 Mo commencé en fin de journée, et refuse le suivant", async () => {
    const size = FILE_CIPHERTEXT_MAX_BYTES;
    // Le nombre de secrets est loin du plafond : c'est le volume qui se remplit, et il ne serre que les fichiers.
    const budget = await dayWith("volume presque plein", { bytes: daily.bytes - 3 * countedBytes(size) });
    expect(await budget.reserve(size, mine)).toBe(true);
    for (let part = 1; part <= partCountFor(size); part++) {
      expect(await budget.receive(expectedPartBytes(size, part) ?? 0, mine), `morceau ${part}`).toBe(true);
    }
    expect([await budget.reserve(size, mine), await budget.reserve(size, other), await budget.reserve(0, mine)]).toEqual(["line-limit", true, true]);
  });

  it("compte aussi chaque renvoi d'un morceau, qui ne peut pas se répéter toute la journée", async () => {
    const budget = await dayWith("morceau renvoyé", { creations: daily.creations * 0.9 });
    expect(await budget.reserve(1, mine)).toBe(true);
    const sends = last - 1 + linePartsBeyondShare;
    expect(await repeated(sends + 1, () => budget.receive(1, mine))).toEqual([...accepted(sends), "line-limit"]);
  });

  it("efface ces compteurs à minuit UTC, garde les totaux jusqu'à la date promise, et ne montre qu'eux", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour compté"));
    const small = { creations: 3, bytes: 0, line: 7, country: "FR" };
    expect(await budget.reserve(0, small)).toBe(true);
    const promised = (await footprint(budget)).alarm ?? 0;
    expect(await budget.reserve(0, small)).toBe(true);
    expect((await record(budget))?.lines?.[7]).toBe(1);
    expect((await footprint(budget)).alarm).toBe(nextUtcDay(Date.now()));
    const totals = await budget.totals();
    expect(Object.keys(totals ?? {}).toSorted()).toEqual(["bytes", "calls", "checks", "countries", "creations", "endings", "failures", "requests"]);

    expect(await runDurableObjectAlarm(budget)).toBe(true);
    expect(await record(budget)).toEqual({ creations: 2, requests: 0, bytes: 0, calls: 8, checks: { creations: 0, requests: 0, bytes: 0 }, countries: { FR: 2 } });
    expect(await budget.totals()).toEqual(totals);
    const { alarm } = await footprint(budget);
    expect(alarm).toBeLessThanOrEqual(promised);
    expect(alarm).toBeGreaterThanOrEqual(promised - DAY_MS);
    expect(promised).toBeGreaterThan(Date.now() + (totalsDays - 1) * DAY_MS);
    expect(await runDurableObjectAlarm(budget)).toBe(true);
    expect(await footprint(budget)).toEqual(NOTHING);
  });
});

describe("création depuis une connexion qui a déjà sa part", () => {
  const open = createWorker({ creation: "public", daily });
  const address = "203.0.113.50";
  const from = (ip: string) => ({ "Content-Type": "application/json", "CF-Connecting-IP": ip });

  /** Aujourd'hui, la journée est presque pleine, et ces numéros y ont pris tant de places chacun. */
  async function taken(places: number, numbers?: readonly number[]) {
    const lines = new Uint16Array(LINE_NUMBERS);
    for (const number of numbers ?? [await lineNumber(address, utcDay(Date.now()))]) lines[number] = places;
    await fill(dailyBudget(env), { creations: daily.creations * 0.9, lines });
  }

  async function createText(ip: string, init: CallInit = {}) {
    const keys = await deriveSecretKeys(newMasterSecret());
    const payload = { tokenHash: keys.tokenHash, ttlSeconds: 3600, ciphertext: toBase64Url(await encryptText(keys, "4821B")) };
    return postJson("/api/new/text", payload, { base: REMOTE, worker: open, headers: from(ip), ...init });
  }

  it("est refusée jusqu'à minuit UTC, avec un code à elle ; une autre adresse crée encore", async () => {
    await taken(last);
    const refused = await createText(address);
    expect(refused.response.status).toBe(429);
    expect(refused.json()).toEqual({ error: "line-limit" });
    const retryAfter = Number(refused.response.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(24 * 3600);
    // Se dire contrôle automatique n'en donne pas une autre.
    expect((await createText(address, { headers: { ...from(address), [CHECK_HEADER]: "1" } })).json()).toEqual({ error: "line-limit" });
    expect((await createText("198.51.100.4")).response.status).toBe(201);
    // Création réservée : on sait qui crée, et tout un bureau peut partager une adresse.
    expect((await createText(address, { base: LOCAL, worker: createWorker({ creation: "private", daily }) })).response.status).toBe(201);
  });

  it.each([
    ["un texte", "/api/new/text", async () => ({ tokenHash: randomToken(), ttlSeconds: 3600, ciphertext: toBase64Url(new Uint8Array(TEXT_CIPHERTEXT_BYTES)) })],
    ["un fichier", "/api/new/file", async () => ({ tokenHash: randomToken(), ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 })],
    ["une demande de secret", "/api/new/request", async () => (await newRequest()).sealed],
  ])("compte %s dont le corps finit d'arriver après minuit sous son numéro du nouveau jour, où sa part est prise", async (_, path, payload) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const midnight = Date.UTC(2035, 5, 11);
      const lines = new Uint16Array(LINE_NUMBERS);
      lines[await lineNumber(address, "2035-06-11")] = last;
      await fill(dailyBudget(env, "2035-06-11"), { creations: daily.creations * 0.9, lines });
      const whole = new TextEncoder().encode(JSON.stringify(await payload()));
      vi.setSystemTime(midnight - 1_000);
      // Rien ne part tant que le Worker ne lit pas : minuit passe entre l'arrivée de la demande et la fin de son corps.
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            vi.setSystemTime(midnight + 1_000);
            controller.enqueue(whole);
            controller.close();
          },
        },
        { highWaterMark: 0 },
      );
      const late = await call(path, { method: "POST", base: REMOTE, worker: open, headers: from(address), body });
      expect([late.response.status, late.json()]).toEqual([429, { error: "line-limit" }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ne donne aux visiteurs de Tor que quelques parts en tout : changer d'adresse n'en rend pas une autre", async () => {
    const exits = Array.from({ length: 40 * TOR_NUMBERS }, (_, index) => `192.0.${index >> 8}.${index & 255}`);
    const numbersOf = (viaTor: boolean) => Promise.all(exits.map((exit) => lineNumber(exit, utcDay(Date.now()), viaTor)));
    const [shared, own] = await Promise.all([numbersOf(true), numbersOf(false)]);
    await taken(last, shared);
    // Une adresse sur mille a, ce jour-là, un numéro que Tor a déjà pris : ce n'est pas elle qu'on essaie.
    const exit = exits.find((_, index) => !shared.includes(own[index] ?? 0)) ?? "";
    expect((await createText(exit, { cf: { country: "T1" } })).json()).toEqual({ error: "line-limit" });
    expect((await createText(exit)).response.status).toBe(201);
  });

  it("n'envoie plus un morceau de fichier une fois sa part bien dépassée, et rien ne s'écrit", async () => {
    await taken(last - 1);
    const { tokenHash } = await deriveSecretKeys(newMasterSecret());
    const size = 2 * ENCRYPTED_RECORD_BYTES;
    const started = await postJson("/api/new/file", { tokenHash, ttlSeconds: 3600, size, partCount: 1 }, { base: REMOTE, worker: open, headers: from(address) });
    expect(started.response.status).toBe(201);
    const { id } = started.json() as { id: string };
    const send = async () => {
      const headers = { "Content-Type": "application/octet-stream", "Content-Length": String(size), "CF-Connecting-IP": address };
      return call("/api/new/file/parts/1", { base: REMOTE, worker: open, id, method: "PUT", headers, body: new Uint8Array(size) });
    };
    expect((await send()).response.status).toBe(204);
    await taken(last + linePartsBeyondShare);
    const before = await storedRecord(id);
    const refused = await send();
    expect([refused.response.status, refused.json()]).toEqual([429, { error: "line-limit" }]);
    expect(await storedRecord(id)).toEqual(before);
  });
});

describe("plafonds du Worker mis en ligne", () => {
  // `call` s'adresse au Worker que sert Cloudflare, et ces nombres sont ceux de docs/security.fr.md. Relus dans la configuration, ils la suivraient où qu'elle aille.
  const deposit = (path: string, content: object) => postJson(path, { tokenHash: randomToken(), ttlSeconds: 3600, ...content });
  const text = () => deposit("/api/new/text", { ciphertext: toBase64Url(new Uint8Array(TEXT_CIPHERTEXT_BYTES)) });
  const file = () => deposit("/api/new/file", { size: ENCRYPTED_RECORD_BYTES, partCount: 1 });

  it("sont de 3 000 créations et de 20 Go de fichiers par jour", async () => {
    await fill(dailyBudget(env), { creations: 2_999 });
    expect((await text()).response.status).toBe(201);
    expect((await text()).json()).toEqual({ error: "daily-limit" });
    // Un fichier d'un seul bloc compte pour 2 Mo : le premier finit de remplir la journée, l'autre la dépasse d'un octet.
    await fill(dailyBudget(env), { bytes: 19_998_000_000 });
    expect((await file()).response.status).toBe(201);
    await fill(dailyBudget(env), { bytes: 19_998_000_001 });
    expect((await file()).json()).toEqual({ error: "daily-limit" });
  });
});
