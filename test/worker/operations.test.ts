/**
 * Ce que le tableau de bord apprend du service : des totaux par jour, où chaque secret compte une
 * fois, et rien qui dise lequel. Compter ne doit jamais gêner la personne qui ouvre un secret.
 */
import { createExecutionContext, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, WorkerEntrypoint } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { answerToken, newRequest } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { CHECK_HEADER, type DayTotals, type Ending, NO_ACTIVITY, NO_ENDINGS, NO_FAILURES, TOR_COUNTRY, UNKNOWN_COUNTRY } from "../../src/shared/daily-totals";
import { lastUtcDays, utcDay } from "../../src/shared/day";
import { ANSWER_BYTES, ENCRYPTED_RECORD_BYTES } from "../../src/shared/layout";
import { newSecretId, type StartedFileResponse, type StatusResponse } from "../../src/shared/protocol";
import { USAGE_KEY } from "../../src/worker/daily-budget";
import { dailyBudget } from "../../src/worker/objects";
import { DAYS_PER_READ, Operations } from "../../src/worker/operations";
import {
  breakStorage,
  call,
  confirmReceived,
  createRequest,
  createTextSecret,
  expireNow,
  footprint,
  NOTHING,
  openSecret,
  postJson,
  randomToken,
  readOnce,
  replaceStorage,
  storedRecord,
  type StoredRequest,
  stubFor,
  withdraw,
} from "./support";

const DAY_MS = 24 * 60 * 60 * 1000;
const operations = () => new Operations(createExecutionContext(), env);
const status = async (id: string) => (await call("/api/status", { id, origin: null })).json() as StatusResponse;

const NOTHING_COUNTED: DayTotals = { ...NO_ACTIVITY, failures: NO_FAILURES, calls: 0, checks: NO_ACTIVITY, countries: {} };

async function today(): Promise<DayTotals> {
  return (await dailyBudget(env).totals()) ?? NOTHING_COUNTED;
}

/** Répond à cette demande : le serveur ne distingue pas le lien chiffré d'un secret de données au hasard. */
async function answerWithAnything({ id, requestKey }: StoredRequest) {
  const answer = toBase64Url(crypto.getRandomValues(new Uint8Array(ANSWER_BYTES)));
  return postJson("/api/request/answer", { token: (await answerToken(requestKey)).token, answer }, { id });
}

/** Attend que les fins comptées depuis `before` soient celles-là : le secret ne les attend pas, le test si. */
async function expectEndings(before: DayTotals, added: Partial<Record<Ending, number>>): Promise<void> {
  await vi.waitFor(async () => {
    const { endings } = await today();
    const since = Object.fromEntries(Object.entries(endings).map(([name, count]) => [name, count - before.endings[name as Ending]]));
    expect(since).toEqual({ ...NO_ENDINGS, ...added });
  });
}

describe("totaux du jour", () => {
  it("compte une fois chaque secret terminé, selon la façon dont il l'a été", async () => {
    const before = await today();
    await readOnce(await createTextSecret("lu"));

    const reclaimed = await createTextSecret("repris");
    // Redemander ne recompte pas.
    for (let time = 0; time < 2; time++) await withdraw(reclaimed.id, reclaimed.followToken);

    const guessed = await createTextSecret("deviné");
    for (let attempt = 0; attempt <= projectConfig.limits.openAttempts; attempt++) await openSecret(guessed.id, randomToken());

    const forgotten = await createTextSecret("jamais lu");
    await expireNow(forgotten.id);
    await runDurableObjectAlarm(stubFor(forgotten.id));

    await expectEndings(before, { opened: 1, withdrawn: 1, attempts: 1, expired: 1 });
    expect((await today()).creations).toBe(before.creations + 4);
  });

  it("compte une demande de secret à part : ni un secret de plus, ni un secret terminé quand elle finit", async () => {
    const before = await today();
    const [waiting, reported, answered] = [await createRequest(), await createRequest(), await createRequest()];
    await expireNow(waiting.id);
    await runDurableObjectAlarm(stubFor(waiting.id));
    await operations().neutralize(reported.id);
    // La réponse, elle, est un secret comme un autre.
    const secret = await createTextSecret("ma réponse");
    expect((await answerWithAnything(answered)).response.status).toBe(200);
    await readOnce(secret);
    await expectEndings(before, { opened: 1 });
    expect(await today()).toMatchObject({ creations: before.creations + 1, requests: (before.requests ?? 0) + 3, bytes: before.bytes });
  });

  it("tient les demandes et les secrets sous le même plafond, dans un seul enregistrement", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour de demandes"));
    const part = projectConfig.limits.countedPartMinBytes;
    const limits = { creations: 3, bytes: part };
    expect([await budget.reserveRequest(limits), await budget.reserve(part, limits), await budget.reserveRequest(limits)]).toEqual([true, true, true]);
    expect([await budget.reserve(0, limits), await budget.reserveRequest(limits)]).toEqual(["daily-limit", "daily-limit"]);
    // Un morceau de fichier qui arrive n'efface rien de ce qui est déjà compté.
    expect(await budget.receive(part, limits)).toBe(true);
    expect(await budget.totals()).toMatchObject({ creations: 1, requests: 2, bytes: part });
    expect(await runInDurableObject(budget, (_instance, { storage }) => [...storage.kv.list()].map(([key]) => key))).toEqual([USAGE_KEY]);
  });

  it("reprend une journée commencée par une version du service qui ne comptait pas les demandes à part", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour de mise en ligne"));
    await runInDurableObject(budget, (_instance, { storage }) => storage.kv.put(USAGE_KEY, { creations: 4, bytes: 7 }));
    expect(await budget.totals()).toMatchObject({ creations: 4, requests: 0, bytes: 7 });
    expect(await budget.reserveRequest({ creations: 5, bytes: 7 })).toBe(true);
    expect(await budget.totals()).toMatchObject({ creations: 4, requests: 1, bytes: 7 });
    expect(await budget.reserve(0, { creations: 5, bytes: 7 })).toBe("daily-limit");
  });

  it("compte un contrôle automatique dans les totaux, et à part, jusqu'à la fin de son secret", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour de contrôle"));
    const part = projectConfig.limits.countedPartMinBytes;
    const limits = { creations: 10, bytes: 10 * part };
    for (const check of [true, true, false, undefined]) expect(await budget.reserve(0, { ...limits, check })).toBe(true);
    expect([await budget.reserveRequest({ ...limits, check: true }), await budget.reserveRequest(limits)]).toEqual([true, true]);
    expect([await budget.receive(part, { ...limits, check: true }), await budget.receive(part, limits)]).toEqual([true, true]);
    for (const check of [true, false, undefined]) await budget.countEnding("opened", check);
    expect(await budget.totals()).toEqual({
      creations: 4,
      requests: 2,
      bytes: 2 * part,
      endings: { ...NO_ENDINGS, opened: 3 },
      failures: NO_FAILURES,
      // Ce que les objets reçoivent sans le Worker : quatre par secret ou demande, deux par morceau.
      calls: 28,
      checks: { creations: 2, requests: 1, bytes: part, endings: { ...NO_ENDINGS, opened: 1 } },
      countries: {},
    });
    // Se dire contrôle ne donne pas une place de plus une fois la journée pleine.
    const full = { creations: 6, bytes: 2 * part, check: true };
    expect([await budget.reserve(0, full), await budget.reserveRequest(full), await budget.receive(1, full)]).toEqual(["daily-limit", "daily-limit", "daily-limit"]);
  });

  it("reconnaît un contrôle à ce qu'il déclare en créant ; le secret d'un visiteur ne porte aucune marque", async () => {
    const before = await today();
    const [visitor, check] = [await createTextSecret("d'un visiteur"), await createTextSecret("d'un contrôle", { [CHECK_HEADER]: "1" })];
    expect(await storedRecord(visitor.id)).not.toHaveProperty("check");
    expect(await storedRecord(check.id)).toHaveProperty("check", true);
    // Qui l'ouvre ne déclare rien : c'est le secret qui sait d'où il vient.
    await readOnce(visitor);
    await readOnce(check);
    await expectEndings(before, { opened: 2 });
    const { checks } = await today();
    expect(checks?.creations).toBe((before.checks?.creations ?? 0) + 1);
    expect(checks?.endings.opened).toBe((before.checks?.endings.opened ?? 0) + 1);
  });

  it("ne donne aucune part aux contrôles d'une journée commencée par une version qui ne les distinguait pas", async () => {
    const limits = { creations: 10, bytes: 10, check: true };
    const begun = async (name: string, key: string, value: object) => {
      const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName(name));
      await runInDurableObject(budget, (_instance, { storage }) => storage.kv.put(key, value));
      expect(await budget.reserve(0, limits)).toBe(true);
      await budget.countEnding("opened", true);
      return budget.totals();
    };
    // Compté en cours de route, ce qui manque passerait pour des visiteurs.
    const [created, ended] = [await begun("créé avant", USAGE_KEY, { creations: 4, requests: 1, bytes: 7 }), await begun("fini avant", "endings", { ...NO_ENDINGS, expired: 2 })];
    expect(created).toEqual({ creations: 5, requests: 1, bytes: 7, endings: { ...NO_ENDINGS, opened: 1 }, failures: NO_FAILURES, calls: 4, countries: {} });
    expect(ended).toEqual({ ...NO_ACTIVITY, creations: 1, endings: { ...NO_ENDINGS, opened: 1, expired: 2 }, failures: NO_FAILURES, calls: 4, countries: {} });
  });

  it("compte les secrets et les demandes des visiteurs selon leur pays : ni les contrôles, ni les morceaux de fichiers", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour de voyages"));
    const part = projectConfig.limits.countedPartMinBytes;
    const from = (country: string) => ({ creations: 6, bytes: 10 * part, country });
    for (const terms of [from("FR"), from("BE"), from("FR"), { ...from("US"), check: true }]) expect(await budget.reserve(0, terms)).toBe(true);
    expect([await budget.reserveRequest(from("BE")), await budget.reserveRequest(from(TOR_COUNTRY))]).toEqual([true, true]);
    expect(await budget.receive(part, from("FR"))).toBe(true);
    // Refusée, une création ne compte nulle part.
    expect(await budget.reserve(0, from("FR"))).toBe("daily-limit");
    expect((await budget.totals())?.countries).toEqual({ FR: 2, BE: 2, [TOR_COUNTRY]: 1 });
    expect(await runInDurableObject(budget, (_instance, { storage }) => [...storage.kv.list()].map(([key]) => key))).toEqual([USAGE_KEY]);
  });

  it("compte les pays dès la mise en ligne, sans attendre le lendemain", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour des premiers pays"));
    await runInDurableObject(budget, (_instance, { storage }) => storage.kv.put(USAGE_KEY, { creations: 4, requests: 1, bytes: 7 }));
    const from = (country: string, check: boolean) => budget.reserve(0, { creations: 10, bytes: 10, country, check });
    // Rien ne dit d'où venaient ces cinq-là. Le contrôle qui suit la mise en ligne, lui, dit que le compte commence.
    expect(await budget.totals()).not.toHaveProperty("countries");
    expect(await from("US", true)).toBe(true);
    expect(await budget.totals()).toHaveProperty("countries", {});
    expect(await from("FR", false)).toBe(true);
    expect(await budget.totals()).toMatchObject({ creations: 6, countries: { FR: 1 } });
  });

  it.each([
    ["FR", "FR"],
    [TOR_COUNTRY, TOR_COUNTRY],
    [undefined, UNKNOWN_COUNTRY],
    ["", UNKNOWN_COUNTRY],
    ["fr", UNKNOWN_COUNTRY],
    ["France", UNKNOWN_COUNTRY],
    ["A1", UNKNOWN_COUNTRY],
  ])("tient le pays de Cloudflare (%j), et n'écrit que deux lettres (%s)", async (given, written) => {
    const before = (await today()).countries?.[written] ?? 0;
    const { sealed } = await newRequest();
    // Cloudflare donne aussi la ville : elle ne va nulle part.
    const { response } = await postJson("/api/new/request", sealed, { cf: { city: "Lyon", ...(given === undefined ? {} : { country: given }) } });
    expect(response.status).toBe(201);
    const { countries = {} } = await today();
    expect(countries[written]).toBe(before + 1);
    expect(Object.keys(countries).filter((country) => !/^[A-Z][A-Z1]$/.test(country))).toEqual([]);
  });

  it("compte une seule fois un secret ouvert dont R2 tarde à effacer le contenu", async () => {
    const before = await today();
    const secret = await createTextSecret("effacé en plusieurs fois");
    await breakStorage(secret.id, "delete");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    await confirmReceived(secret.id, page);
    await runDurableObjectAlarm(stubFor(secret.id));
    await breakStorage(secret.id);
    await runDurableObjectAlarm(stubFor(secret.id));
    expect(await env.BLOBS.head(projectConfig.storage.textPrefix + secret.id)).toBeNull();
    await expectEndings(before, { opened: 1 });
  });

  it("laisse un secret se lire et s'effacer quand le compteur ne répond pas", async () => {
    const secret = await createTextSecret("sans compteur");
    await runInDurableObject(stubFor(secret.id), (instance) => {
      const broken = { idFromName: () => { throw new Error("compteur en panne"); } };
      Object.assign(instance, { env: { ...env, DAILY_BUDGET: broken } });
    });
    const page = randomToken();
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);
    expect((await confirmReceived(secret.id, page)).json()).toEqual({ erased: true });
    expect(await status(secret.id)).toEqual({ state: "gone", reason: "opened" });
  });

  it("s'efface au bout du délai annoncé : pas avant, pour se lire encore le dernier jour, ni après", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour ancien"));
    const [asked, kept] = [Date.now(), projectConfig.limits.totalsDays * DAY_MS];
    await budget.countEnding("expired");
    const { alarm } = await footprint(budget);
    expect(alarm).toBeGreaterThanOrEqual(asked + kept);
    expect(alarm).toBeLessThanOrEqual(Date.now() + kept);
    expect(await budget.totals()).toEqual({ ...NOTHING_COUNTED, endings: { ...NO_ENDINGS, expired: 1 } });
    expect(await runDurableObjectAlarm(budget)).toBe(true);
    expect(await footprint(budget)).toEqual(NOTHING);
    expect(await budget.totals()).toBeNull();
  });
});

describe("point d'entrée du tableau de bord", () => {
  it("n'offre que deux opérations : les totaux, et l'effacement", () => {
    // Cloudflare laisse le tableau appeler tout ce que porte la classe, même ce que TypeScript dit privé.
    expect(Object.getOwnPropertyNames(Operations.prototype).toSorted()).toEqual(["constructor", "dailyTotals", "neutralize"]);
    expect(Object.getPrototypeOf(Operations)).toBe(WorkerEntrypoint);
  });

  it("rend les jours du plus ancien au plus récent, et dit qu'un jour sans rien est inconnu", async () => {
    await createTextSecret("compté");
    const days = await operations().dailyTotals(3);
    const now = Date.now();
    expect(days.map(({ day }) => day)).toEqual([utcDay(now - 2 * DAY_MS), utcDay(now - DAY_MS), utcDay(now)]);
    expect(days.slice(0, 2).map(({ totals }) => totals)).toEqual([null, null]);
    expect(days[2]?.totals?.creations).toBeGreaterThan(0);
    // Regarder un jour vide n'y écrit rien.
    expect(await footprint(dailyBudget(env, utcDay(now - DAY_MS)))).toEqual(NOTHING);
  });

  it("lit les jours par paquets, sans remonter plus loin que ce que le service garde", async () => {
    const read = async (count: number, before?: string) => (await operations().dailyTotals(count, before)).map(({ day }) => day);
    const all = lastUtcDays(Date.now(), projectConfig.limits.totalsDays);
    const recent = await read(10_000);
    expect(recent).toEqual(all.slice(-DAYS_PER_READ));
    expect(await read(2, recent[0])).toEqual(all.slice(-DAYS_PER_READ - 2, -DAYS_PER_READ));
    expect(await read(5, all[3])).toEqual(all.slice(0, 3));
    expect(await read(5, all[0])).toEqual([]);
    for (const count of [0, -1, Number.NaN]) expect(await read(count)).toEqual(all.slice(-1));
  });

  it("efface un secret signalé sans l'ouvrir ; le destinataire lit qu'il a été détruit", async () => {
    const stored = async () => (await env.BLOBS.list()).objects.map(({ key }) => key);
    const [before, others] = [await today(), new Set(await stored())];
    const secret = await createTextSecret("signalé");
    expect(await operations().neutralize(secret.id)).toEqual({ erased: true, reason: "attempts" });
    // Rien de lui ne reste, même rangé ailleurs.
    expect((await stored()).filter((key) => !others.has(key))).toEqual([]);
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "attempts" });
    // Une seconde demande le dit déjà effacé.
    expect(await operations().neutralize(secret.id)).toEqual({ erased: false, reason: "attempts" });
    await expectEndings(before, { attempts: 1 });
  });

  it("n'efface pas la réponse avec la demande signalée : c'est un secret à part, que seul son lien de suivi reprend", async () => {
    const [request, secret] = [await createRequest(), await createTextSecret("ma réponse")];
    expect((await answerWithAnything(request)).json()).toEqual({ state: "answered" });
    expect(await operations().neutralize(request.id)).toEqual({ erased: true, reason: "cancelled" });
    // Le tableau de bord le dit à la personne qui l'a effacée : voir ses messages.
    expect(await status(secret.id)).toMatchObject({ state: "sealed" });
    expect((await withdraw(secret.id, secret.followToken)).response.status).toBe(200);
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "withdrawn" });
  });

  it("arrête l'envoi d'un fichier signalé avant d'être arrivé en entier : son lien circule peut-être déjà", async () => {
    const before = await today();
    const { json } = await postJson("/api/new/file", { tokenHash: randomToken(), ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 });
    const { id } = json() as StartedFileResponse;
    const headers = { "Content-Type": "application/octet-stream", "Content-Length": String(ENCRYPTED_RECORD_BYTES) };
    const send = () => call("/api/new/file/parts/1", { id, method: "PUT", headers, body: new Uint8Array(ENCRYPTED_RECORD_BYTES) });
    expect((await send()).response.status).toBe(204);

    // R2 l'assemble pendant que le signalement arrive : ce qu'il vient de ranger s'efface aussi, et la raison reste.
    const { BLOBS } = env;
    await replaceStorage(id, {
      delete: (key: string) => BLOBS.delete(key),
      resumeMultipartUpload(key: string, uploadId: string) {
        const upload = BLOBS.resumeMultipartUpload(key, uploadId);
        const complete = async (parts: R2UploadedPart[]) => {
          const whole = await upload.complete(parts);
          expect(await operations().neutralize(id)).toEqual({ erased: true, reason: "attempts" });
          return whole;
        };
        return { abort: () => upload.abort(), complete };
      },
    });
    expect((await call("/api/new/file/complete", { id, method: "POST" })).response.status).toBe(404);
    expect((await call("/api/new/file/complete", { id, method: "POST" })).response.status).toBe(404);
    expect((await send()).response.status).toBe(404);
    expect(await status(id)).toEqual({ state: "gone", reason: "attempts" });
    expect(await BLOBS.head(projectConfig.storage.filePrefix + id)).toBeNull();
    await expectEndings(before, { attempts: 1 });
  });

  it("ne touche pas à un secret déjà ouvert : la page qui le reçoit n'y perd rien", async () => {
    const secret = await createTextSecret("en cours de lecture");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    expect(await operations().neutralize(secret.id)).toEqual({ erased: false, reason: "opened" });
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);
  });

  it("n'écrit rien pour un identifiant inconnu, et refuse ce qui n'en est pas un", async () => {
    const id = newSecretId();
    expect(await operations().neutralize(id)).toEqual({ erased: false, reason: null });
    expect(await footprint(stubFor(id))).toEqual(NOTHING);
    await expect(operations().neutralize("pas un identifiant")).rejects.toThrow(TypeError);
  });
});
