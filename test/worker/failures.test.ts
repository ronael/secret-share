/**
 * Les erreurs du service : comptées pour le tableau de bord, selon ce que voulait le visiteur, sans
 * rien qui dise qui, ni quel secret, et sans jamais aggraver la panne qu'elles racontent.
 */
import { createExecutionContext, listDurableObjectIds, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newRequest } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { FAILED_ACTIONS, type FailedAction, failedActions, type Failures, NO_FAILURES } from "../../src/shared/daily-totals";
import { ANSWER_BYTES, ENCRYPTED_RECORD_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import { newSecretId, SECRET_ID_HEADER, type StartedFileResponse } from "../../src/shared/protocol";
import worker, { createWorker } from "../../src/worker/index";
import { dailyBudget } from "../../src/worker/objects";
import {
  breakStorage,
  call,
  type CallInit,
  type CallResult,
  createTextSecret,
  expireNow,
  inside,
  LOCAL,
  openSecret,
  postJson,
  randomToken,
  refuseWrites,
  REMOTE,
  replaceStorage,
  storedRecord,
  storedState,
  stubFor,
  withdraw,
} from "./support";

const { countedFailures, creationsPerMinute, daily } = projectConfig.limits;

const failing = (message: string) => () => Promise.reject(new Error(message));
/** Un R2 dont chaque réponse au Worker est cette erreur. */
function brokenStorage(message = "R2 ne répond pas") {
  return { BLOBS: { get: failing(message), resumeMultipartUpload: () => ({ uploadPart: failing(message) }) } };
}

async function failures(): Promise<Failures> {
  return (await dailyBudget(env).totals())?.failures ?? NO_FAILURES;
}

/** Ce que ces appels ont ajouté au compte du jour. */
async function counted(ask: () => Promise<unknown>): Promise<Partial<Record<FailedAction, number>>> {
  const before = await failures();
  await ask();
  const after = await failures();
  return Object.fromEntries(FAILED_ACTIONS.map((action) => [action, after[action] - before[action]]).filter(([, added]) => added !== 0));
}

/** Un fichier d'un bloc, annoncé ; ses octets, quelconques, passent pour chiffrés. */
async function startFile(token = randomToken()): Promise<string> {
  const { json } = await postJson("/api/new/file", { tokenHash: token, ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 });
  return (json() as StartedFileResponse).id;
}

function putPart(id: string, init: CallInit = {}): Promise<CallResult> {
  const headers = { "Content-Type": "application/octet-stream", "Content-Length": String(ENCRYPTED_RECORD_BYTES) };
  return call("/api/new/file/parts/1", { id, method: "PUT", headers, body: new Uint8Array(ENCRYPTED_RECORD_BYTES), ...init });
}

const completeFile = (id: string) => call("/api/new/file/complete", { id, method: "POST" });

/** Le service dit au visiteur qu'il n'est pas disponible, et rien de plus. */
async function unavailable(asked: Promise<CallResult>): Promise<void> {
  const { response, json } = await asked;
  expect(response.status).toBe(503);
  expect(json()).toEqual({ error: "unavailable" });
}

afterEach(() => vi.restoreAllMocks());

describe("erreurs du service", () => {
  it("se comptent selon ce que voulait le visiteur, quand R2 ne répond plus", async () => {
    const id = await startFile();
    expect(await counted(() => unavailable(putPart(id, { bindings: brokenStorage() })))).toEqual({ create: 1 });

    await putPart(id);
    await breakStorage(id, "complete");
    expect(await counted(() => unavailable(completeFile(id)))).toEqual({ create: 1 });

    const text = await createTextSecret("scellé");
    await breakStorage(text.id, "get");
    // Deux clics, deux erreurs : le service ne sait pas qu'il s'agit de la même personne.
    expect(await counted(async () => {
      for (let click = 0; click < 2; click++) await unavailable(openSecret(text.id, text.token));
    })).toEqual({ open: 2 });
  });

  it("comptent un téléchargement manqué, et ce que le service ne sait ranger ailleurs", async () => {
    const text = await createTextSecret("peu importe son contenu");
    const reader = randomToken();
    await openSecret(text.id, text.token, reader);
    const authorized = { SECRET_BOX: { idFromName: String, get: () => ({ authorizeDownload: () => Promise.resolve({ status: "ok", key: "f/x" }) }) } };
    const download = () => call("/api/download", { headers: { Authorization: `Bearer ${reader}` }, id: text.id, bindings: { ...authorized, ...brokenStorage() } });
    expect(await counted(() => unavailable(download()))).toEqual({ download: 1 });

    const silent = { SECRET_BOX: { idFromName: String, get: () => ({ status: failing("objet injoignable") }) } };
    expect(await counted(() => unavailable(call("/api/status", { id: text.id, bindings: silent })))).toEqual({ other: 1 });
  });

  it("rangent avec les créations une demande de secret, et la réponse qu'on y laisse", async () => {
    const broken = failing("objet injoignable");
    const bindings = { SECRET_BOX: { idFromName: String, get: () => ({ createRequest: broken, answerRequest: broken, collectAnswer: broken }) } };
    const id = newSecretId();
    const token = randomToken();
    const { sealed } = await newRequest();
    expect(await counted(() => unavailable(postJson("/api/new/request", sealed, { bindings })))).toEqual({ create: 1 });
    const answer = toBase64Url(new Uint8Array(ANSWER_BYTES));
    expect(await counted(() => unavailable(postJson("/api/request/answer", { token, answer }, { id, bindings })))).toEqual({ create: 1 });
    // La page qui attend regarde si une réponse est là : elle n'ouvre encore rien.
    expect(await counted(() => unavailable(postJson("/api/request/collect", { token }, { id, bindings })))).toEqual({ other: 1 });
  });

  it("ne comprennent aucun refus : le service a fait ce qu'il devait", async () => {
    const secret = await createTextSecret("intact");
    const open = createWorker({ creation: "public", daily });
    const full = createWorker({ creation: "public", daily: { creations: 0, bytes: daily.bytes } });
    const announce = { tokenHash: randomToken(), ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 };
    const headers = { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.9" };
    const statuses: number[] = [];
    const refusals = [
      () => openSecret(secret.id, randomToken()),
      () => withdraw(secret.id, randomToken()),
      () => openSecret(secret.id, "court"),
      () => call("/api/inconnu"),
      // Le plafond du jour, puis la limite par adresse, que le compteur de Cloudflare tient sans toucher à l'objet du jour.
      () => postJson("/api/new/file", announce, { base: REMOTE, worker: full }),
      ...Array<() => Promise<CallResult>>(creationsPerMinute + 1).fill(() => postJson("/api/new/file", {}, { base: REMOTE, headers, worker: open })),
    ];
    expect(await counted(async () => {
      for (const ask of refusals) statuses.push((await ask()).response.status);
    })).toEqual({});
    expect(new Set(statuses)).toEqual(new Set([403, 400, 404, 503, 429]));
  });

  it("ne comprennent ni un envoi que le visiteur coupe, ni une fin d'envoi demandée deux fois", async () => {
    // Les mots du runtime quand le corps de la requête s'arrête en route.
    const cut = "Network connection lost.";
    const id = await startFile();
    expect(await counted(() => putPart(id, { bindings: brokenStorage(cut) }))).toEqual({});
    const body = new ReadableStream({ pull: (controller) => controller.error(new Error(cut)) });
    expect(await counted(() => call("/api/new/text", { method: "POST", headers: { "Content-Type": "application/json" }, body }))).toEqual({});

    await putPart(id);
    const both = await counted(async () => {
      const answers = await Promise.all([completeFile(id), completeFile(id)]);
      expect(answers.map(({ response }) => response.status).toSorted()).toEqual([201, 503]);
    });
    expect(both).toEqual({});
    expect(await storedState(id)).toBe("ready");
  });

  it("ne changent ni ne retardent la réponse, même quand le compteur ne répond pas", async () => {
    const secret = await createTextSecret("toujours scellé");
    await breakStorage(secret.id, "get");
    const open = (bindings: object) => postJson("/api/open", { token: secret.token, readerToken: randomToken() }, { id: secret.id, bindings });
    const refuse = () => {
      throw new Error("compteur en panne");
    };
    await unavailable(open({ DAILY_BUDGET: { idFromName: refuse } }));
    await unavailable(open({ DAILY_BUDGET: { idFromName: String, get: () => ({ countFailure: failing("quota épuisé") }) } }));

    // Un compteur qui ne répond jamais : le visiteur, lui, a déjà sa réponse.
    const headers = { Origin: LOCAL, "Content-Type": "application/json", [SECRET_ID_HEADER]: secret.id };
    const request = new Request(`${LOCAL}/api/open`, { method: "POST", headers, body: JSON.stringify({ token: secret.token, readerToken: randomToken() }) });
    const never = { DAILY_BUDGET: { idFromName: String, get: () => ({ countFailure: () => new Promise(() => undefined) }) } };
    expect((await worker.fetch(request, { ...env, ...(never as object) }, createExecutionContext())).status).toBe(503);

    await breakStorage(secret.id);
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
  });

  it("ferment la création quand c'est le compteur du jour qui manque : rien ne se crée sans être compté", async () => {
    const broken = failing("compteur en panne");
    const counter = { idFromName: String, get: () => ({ reserve: broken, reserveRequest: broken, receive: broken, countFailure: broken }) };
    const init = { bindings: { DAILY_BUDGET: counter } };
    const common = { tokenHash: randomToken(), ttlSeconds: 3600 };
    const id = await startFile();
    const boxes = await listDurableObjectIds(env.SECRET_BOX);
    await unavailable(postJson("/api/new/text", { ...common, ciphertext: toBase64Url(new Uint8Array(TEXT_CIPHERTEXT_BYTES)) }, init));
    await unavailable(postJson("/api/new/file", { ...common, size: ENCRYPTED_RECORD_BYTES, partCount: 1 }, init));
    await unavailable(postJson("/api/new/request", (await newRequest()).sealed, init));
    expect(await listDurableObjectIds(env.SECRET_BOX)).toHaveLength(boxes.length);

    // Un morceau non plus n'entre pas : c'est alors l'objet du fichier qui demande au compteur.
    const waiting = await storedRecord(id);
    await runInDurableObject(stubFor(id), (instance) => {
      Object.assign(instance, { env: { ...env, DAILY_BUDGET: counter } });
    });
    await unavailable(putPart(id));
    expect(await storedRecord(id)).toEqual(waiting);
  });

  it("se voient encore quand le jour ne peut plus rien écrire : c'est là qu'il y en a le plus", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("écritures épuisées"));
    const spies = await runInDurableObject(budget, (_instance, { storage }) => [
      vi.spyOn(storage.kv, "put").mockImplementation(() => {
        throw new Error("quota épuisé");
      }),
      vi.spyOn(storage, "setAlarm").mockRejectedValue(new Error("quota épuisé")),
    ]);
    for (const action of ["open", "create", "open"] as const) await budget.countFailure(action).catch(() => undefined);
    expect(await budget.totals()).toMatchObject({ creations: 0, failures: { ...NO_FAILURES, open: 2, create: 1 } });
    // Dès que l'objet écrit de nouveau, la suivante emporte celles-là.
    for (const spy of spies) spy.mockRestore();
    await budget.countFailure("download");
    const kept = await runInDurableObject(budget, (_instance, { storage }) => storage.kv.get("failures"));
    expect(kept).toEqual({ ...NO_FAILURES, open: 2, create: 1, download: 1 });
  });

  it("n'écrivent plus rien une fois leur compte plein : une panne n'épuise pas les écritures du jour", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour de panne"));
    await budget.countFailure("open");
    expect(await budget.totals()).toMatchObject({ creations: 0, failures: { ...NO_FAILURES, open: 1 } });
    await runInDurableObject(budget, (_instance, { storage }) => storage.kv.put("failures", { ...NO_FAILURES, open: countedFailures - 1 }));
    await budget.countFailure("create");
    await runInDurableObject(budget, (instance) => {
      Object.assign(instance, {
        save: () => {
          throw new Error("une écriture de trop");
        },
      });
    });
    await budget.countFailure("create");
    const { failures: kept = NO_FAILURES } = (await budget.totals()) ?? {};
    expect(kept).toEqual({ ...NO_FAILURES, open: countedFailures - 1, create: 1 });
    expect(failedActions(kept)).toBe(countedFailures);
  });

  it("laissent dans les journaux ce que voulait le visiteur, sans l'identifiant du secret ni le message", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const secret = await createTextSecret("discret");
    await breakStorage(secret.id, "get");
    await unavailable(postJson("/api/open", { token: secret.token, readerToken: randomToken() }, { id: secret.id, base: REMOTE }));
    expect(logged.mock.calls).toEqual([["Erreur inattendue (open)", "Error"]]);
  });

  it("ne sortent d'un objet qu'avec leur genre : le message de R2 peut contenir l'identifiant du secret", async () => {
    // Ce que lance un objet entre tel quel dans les journaux de Cloudflare.
    const [text, file] = [newSecretId(), newSecretId()];
    const [sealed, cut, expired] = [await createTextSecret("à ouvrir"), await createTextSecret("coupé en route"), await createTextSecret("échu")];
    await expireNow(expired.id);
    await refuseWrites(expired.id);
    const named = (id: string) => () => Promise.reject(new TypeError(`${id} : R2 ne répond pas`));
    for (const id of [text, file, sealed.id, expired.id]) await replaceStorage(id, { put: named(id), get: named(id), delete: named(id), createMultipartUpload: named(id) });
    await replaceStorage(cut.id, { get: () => Promise.resolve({ arrayBuffer: named(cut.id) }) });
    const common = { tokenHash: randomToken(), followHash: null, ttlSeconds: 3600 };
    const asks = [
      () => inside(text, (box) => box.createText({ id: text, ...common, ciphertext: new Uint8Array(TEXT_CIPHERTEXT_BYTES) })),
      () => inside(file, (box) => box.createFile({ id: file, ...common, size: ENCRYPTED_RECORD_BYTES, partCount: 1 })),
      () => inside(sealed.id, (box) => box.open(sealed.token, randomToken())),
      () => inside(cut.id, (box) => box.open(cut.token, randomToken())),
      () => runDurableObjectAlarm(stubFor(expired.id)),
    ];
    for (const ask of asks) {
      const thrown = await ask().then(() => null, (error: Error) => error);
      expect([thrown?.message, thrown?.cause]).toEqual(["R2 : TypeError", undefined]);
    }
  });
});
