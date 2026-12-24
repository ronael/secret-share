/**
 * Demander un secret : une seule réponse par demande, que seul lit qui l'a demandée. Le lien
 * envoyé ne permet ni de la lire, ni d'annuler ; le serveur n'en garde rien de lisible.
 */
import { createExecutionContext, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { acceptInvitation, answerToken, newMasterSecret, newRequest, openAnswer, openKeyring, ownerToken, type SecretLink, sealAnswer } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { ANSWER_BYTES, INVITATION_BYTES, KEYRING_BYTES, SPARE_KEY_BYTES } from "../../src/shared/layout";
import { type CollectResponse, type CreatedResponse, newSecretId, type RequestStatusResponse } from "../../src/shared/protocol";
import { Operations } from "../../src/worker/operations";
import { REQUEST_KEY } from "../../src/worker/request-desk";
import type { SecretBox } from "../../src/worker/secret-box";
import { call, contents, createRequest, createTextSecret, expireNow, expireUnnoticed, footprint, inside, NOTHING, openSecret, postJson, randomToken, refuseWrites, type StoredRequest, stubFor } from "./support";

const DAY_MS = 24 * 60 * 60 * 1000;
const LIFE_MS = projectConfig.limits.requestSeconds * 1000;

const random = (size: number) => toBase64Url(crypto.getRandomValues(new Uint8Array(size)));
const status = async (id: string) => (await call("/api/request/status", { id, origin: null })).json() as RequestStatusResponse;
const collect = async (request: StoredRequest) => postJson("/api/request/collect", { token: (await ownerToken(request.ownerKey)).token }, { id: request.id });
const cancel = async (request: StoredRequest) => postJson("/api/request/cancel", { token: (await ownerToken(request.ownerKey)).token }, { id: request.id });
const keepSpare = async (request: StoredRequest, spare: object) =>
  postJson("/api/request/spare-key", { token: (await ownerToken(request.ownerKey)).token, ...spare }, { id: request.id });
const unlock = (request: StoredRequest, token: string) => postJson("/api/request/unlock", { token }, { id: request.id });
/** Choisit cette phrase pour revenir. */
const depositPhrase = async (request: StoredRequest, phrase: string) =>
  keepSpare(request, { kind: "passphrase", spareKey: random(SPARE_KEY_BYTES), tokenHash: await hashOf(phrase) });
const answer = async (request: StoredRequest, sealed: string) =>
  postJson("/api/request/answer", { token: (await answerToken(request.requestKey)).token, answer: sealed }, { id: request.id });

const hashOf = async (token: string) => toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64Url(token))));

/** Ce que fait la page de qui répond : lire l'invitation, puis y chiffrer le lien de son secret. */
async function sealedFor(request: StoredRequest, secret: SecretLink): Promise<string> {
  const found = await status(request.id);
  if (found.state !== "waiting") throw new Error("demande en attente attendue");
  return sealAnswer({ id: request.id, requestKey: request.requestKey }, await acceptInvitation(request.requestKey, found.invitation), secret);
}

describe("demande de secret", () => {
  it("rapporte à qui l'a faite le lien du secret déposé, autant de fois qu'elle le redemande", async () => {
    const before = Date.now();
    const request = await createRequest();
    expect(request.expiresAt).toBeGreaterThanOrEqual(before + LIFE_MS);
    expect(await status(request.id)).toEqual({ state: "waiting", expiresAt: request.expiresAt, invitation: request.sealed.invitation });
    expect((await collect(request)).json()).toEqual({ state: "waiting", expiresAt: request.expiresAt, keyring: request.sealed.keyring });
    // Le serveur n'en garde rien d'autre que ce qu'il a reçu : ni qui demande, ni d'où.
    expect((await contents(request.id)).records).toEqual([["request", { ...request.sealed, state: "waiting", deadline: request.expiresAt }]]);

    const secret = { id: newSecretId(), master: newMasterSecret(), hasPassphrase: false };
    const sealed = await sealedFor(request, secret);
    const answered = await answer(request, sealed);
    expect(answered.response.status).toBe(200);
    expect(answered.json()).toEqual({ state: "answered" });
    // Le lien de demande dit seulement qu'une réponse est là.
    expect(await status(request.id)).toEqual({ state: "answered" });

    for (let time = 0; time < 2; time++) {
      const collected = (await collect(request)).json() as CollectResponse;
      if (collected.state !== "answered") throw new Error("réponse attendue");
      expect(collected.expiresAt).toBeGreaterThanOrEqual(before + LIFE_MS);
      expect(await openAnswer(request.id, await openKeyring(request.ownerKey, collected.keyring), collected.answer)).toEqual(secret);
    }
  });

  it("n'accepte qu'une réponse, la première, et la reconnaît si elle revient", async () => {
    const request = await createRequest();
    const first = random(ANSWER_BYTES);
    expect((await answer(request, first)).json()).toEqual({ state: "answered" });
    // La confirmation s'était perdue : la même réponse, redéposée, passe, et ne repousse pas l'échéance.
    const before = await contents(request.id);
    expect((await answer(request, first)).json()).toEqual({ state: "answered" });
    expect(await contents(request.id)).toEqual(before);
    const second = await answer(request, random(ANSWER_BYTES));
    expect(second.response.status).toBe(409);
    expect(second.json()).toEqual({ error: "conflict" });
    expect((await collect(request)).json()).toMatchObject({ state: "answered", answer: first });
  });

  it("n'a qu'un gagnant quand deux réponses, ou une réponse et une annulation, arrivent dans le même tour", async () => {
    const tokens = async (request: StoredRequest) => [(await answerToken(request.requestKey)).token, (await ownerToken(request.ownerKey)).token] as const;
    const twice = await createRequest();
    const [answering, owning] = await tokens(twice);
    const [first, second] = [random(ANSWER_BYTES), random(ANSWER_BYTES)];
    expect(await inside(twice.id, (box) => Promise.all([box.answerRequest(answering, first), box.answerRequest(answering, second)]))).toEqual([
      { status: "answered" },
      { status: "conflict" },
    ]);
    expect(await inside(twice.id, (box) => box.collectAnswer(owning))).toMatchObject({ status: "answered", answer: first });

    const saved = await createRequest();
    const [toAnswer, toCancelLate] = await tokens(saved);
    expect(await inside(saved.id, (box) => Promise.all([box.answerRequest(toAnswer, first), box.cancelRequest(toCancelLate)]))).toEqual([
      { status: "answered" },
      { status: "answered" },
    ]);
    expect(await status(saved.id)).toEqual({ state: "answered" });

    const dropped = await createRequest();
    const [tooLate, toCancel] = await tokens(dropped);
    const gone = { status: "gone", reason: "cancelled" };
    expect(await inside(dropped.id, (box) => Promise.all([box.cancelRequest(toCancel), box.answerRequest(tooLate, first)]))).toEqual([gone, gone]);
  });

  it("garde la réponse et le double de la clé arrivés dans le même tour, quel que soit le premier", async () => {
    for (const answerFirst of [true, false]) {
      const request = await createRequest();
      const [{ token: answering }, { token: owning }] = [await answerToken(request.requestKey), await ownerToken(request.ownerKey)];
      const spare = { kind: "passkey", spareKey: random(SPARE_KEY_BYTES) } as const;
      const calls = [(box: SecretBox) => box.answerRequest(answering, random(ANSWER_BYTES)), (box: SecretBox) => box.keepSpareKey(owning, spare)];
      await inside(request.id, (box) => Promise.all((answerFirst ? calls : calls.toReversed()).map((run) => run(box))));
      expect(await status(request.id)).toEqual({ state: "answered", passkey: spare.spareKey });
    }
  });

  it("garde la réponse si l'alarme de l'ancienne échéance sonne juste après", async () => {
    const request = await createRequest();
    await answer(request, random(ANSWER_BYTES));
    const before = await contents(request.id);
    await inside(request.id, (box) => box.alarm());
    expect(await contents(request.id)).toEqual(before);
  });

  it("ne laisse pas le lien envoyé lire la réponse ni annuler, ni un inconnu répondre", async () => {
    const request = await createRequest();
    const { token: answering } = await answerToken(request.requestKey);
    const { token: owning } = await ownerToken(request.ownerKey);
    const sealed = random(ANSWER_BYTES);
    const refused = [
      await postJson("/api/request/collect", { token: answering }, { id: request.id }),
      await postJson("/api/request/cancel", { token: answering }, { id: request.id }),
      await postJson("/api/request/answer", { token: owning, answer: sealed }, { id: request.id }),
      await postJson("/api/request/answer", { token: randomToken(), answer: sealed }, { id: request.id }),
    ];
    for (const { response, json } of refused) {
      expect(response.status).toBe(403);
      expect(json()).toEqual({ error: "bad-token" });
    }
    // Se tromper ne coûte rien à personne : la demande attend toujours.
    expect(await status(request.id)).toMatchObject({ state: "waiting" });
  });

  it("s'annule tant que personne n'a répondu, et le dit à qui voudrait encore répondre", async () => {
    const request = await createRequest();
    expect((await cancel(request)).json()).toEqual({ state: "gone", reason: "cancelled" });
    // La réponse a pu se perdre : redemander donne la même.
    expect((await cancel(request)).json()).toEqual({ state: "gone", reason: "cancelled" });
    expect(await status(request.id)).toEqual({ state: "gone", reason: "cancelled" });
    const late = await answer(request, random(ANSWER_BYTES));
    expect(late.response.status).toBe(200);
    expect(late.json()).toEqual({ state: "gone", reason: "cancelled" });
    expect((await collect(request)).json()).toEqual({ state: "gone", reason: "cancelled" });
  });

  it("ne s'annule plus une fois la réponse arrivée : elle serait perdue sans avoir été lue", async () => {
    const request = await createRequest();
    const sealed = random(ANSWER_BYTES);
    await answer(request, sealed);
    expect((await cancel(request)).json()).toEqual({ state: "answered" });
    expect((await collect(request)).json()).toMatchObject({ state: "answered", answer: sealed });
  });

  it("expire à l'heure dite, que l'alarme ait déjà sonné ou non", async () => {
    const request = await createRequest();
    await expireNow(request.id);
    expect(await status(request.id)).toEqual({ state: "gone", reason: "expired" });
    expect((await answer(request, random(ANSWER_BYTES))).json()).toEqual({ state: "gone", reason: "expired" });
    expect((await cancel(request)).json()).toEqual({ state: "gone", reason: "expired" });
    expect(await runDurableObjectAlarm(stubFor(request.id))).toBe(true);
    expect((await collect(request)).json()).toEqual({ state: "gone", reason: "expired" });
  });

  it("s'efface au premier appel, quel qu'il soit, si l'alarme y a renoncé, et répond la même chose", async () => {
    const expired = { state: "gone", reason: "expired" };
    const spare = { kind: "passkey", spareKey: random(SPARE_KEY_BYTES) };
    const asks: ((request: StoredRequest) => Promise<unknown>)[] = [
      ({ id }) => status(id),
      async (request) => (await answer(request, random(ANSWER_BYTES))).json(),
      async (request) => (await collect(request)).json(),
      async (request) => (await cancel(request)).json(),
      async (request) => (await keepSpare(request, { ...spare, spareKey: random(SPARE_KEY_BYTES) })).json(),
      async (request) => (await unlock(request, randomToken())).json(),
    ];
    for (const [index, ask] of asks.entries()) {
      const request = await createRequest();
      await keepSpare(request, spare);
      await answer(request, random(ANSWER_BYTES));
      await expireUnnoticed(request.id);
      const allowWrites = await refuseWrites(request.id);
      expect(await ask(request), `appel ${index}`).toEqual(expired);
      allowWrites();
      for (let time = 0; time < 2; time++) expect(await ask(request), `appel ${index}`).toEqual(expired);
      const { records, alarm } = await contents(request.id);
      expect(records, `appel ${index}`).toEqual([["request", { ...expired, deadline: alarm }]]);

      await expireUnnoticed(request.id);
      expect(await ask(request), `appel ${index}`).toEqual(expired);
      expect(await footprint(stubFor(request.id)), `appel ${index}`).toEqual(NOTHING);
    }
  });

  it("n'en garde ensuite que la raison, trente jours, puis plus rien", async () => {
    for (const end of [cancel, async (request: StoredRequest) => (await expireNow(request.id), runDurableObjectAlarm(stubFor(request.id)))]) {
      const request = await createRequest();
      const stub = stubFor(request.id);
      await end(request);
      const kept = await runInDurableObject(stub, (_instance, { storage }) => storage.kv.get<object>(REQUEST_KEY));
      expect(Object.keys(kept ?? {}).toSorted()).toEqual(["deadline", "reason", "state"]);
      const { alarm } = await footprint(stub);
      if (alarm === null) throw new Error("terme attendu");
      expect(alarm % DAY_MS).toBe(0);
      expect(alarm).toBeGreaterThanOrEqual(Date.now() + projectConfig.limits.tombstoneSeconds * 1000 - 1000);
      // Une alarme en avance ne raccourcit pas le délai.
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(await footprint(stub)).toMatchObject({ alarm });
      await expireNow(request.id);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(await footprint(stub)).toEqual(NOTHING);
      expect(await status(request.id)).toEqual({ state: "gone" });
    }
  });

  it("n'écrit rien pour un lien inconnu, et ne prend pas un secret pour une demande, ni l'inverse", async () => {
    const id = newSecretId();
    const token = randomToken();
    const answers = [
      await call("/api/request/status", { id, origin: null }),
      await postJson("/api/request/answer", { token, answer: random(ANSWER_BYTES) }, { id }),
      await postJson("/api/request/collect", { token }, { id }),
      await postJson("/api/request/cancel", { token }, { id }),
    ];
    for (const { json } of answers) expect(json()).toEqual({ state: "gone" });
    expect(await footprint(stubFor(id))).toEqual(NOTHING);

    const secret = await createTextSecret("un secret");
    expect(await status(secret.id)).toEqual({ state: "gone" });
    const request = await createRequest();
    expect((await call("/api/status", { id: request.id, origin: null })).json()).toEqual({ state: "gone" });
    expect((await postJson("/api/open", { token, readerToken: randomToken() }, { id: request.id })).json()).toEqual({ error: "gone" });
  });

  it("ne perd rien quand on appelle les routes d'un secret avec l'identifiant d'une demande, dans quelque état qu'elle soit", async () => {
    const [waiting, answered, cancelled] = [await createRequest(), await createRequest(), await createRequest()];
    await answer(answered, random(ANSWER_BYTES));
    await cancel(cancelled);
    for (const { id } of [waiting, answered, cancelled]) {
      const before = await contents(id);
      // Six ouvertures : au cinquième jeton faux, un secret s'efface.
      for (let time = 0; time < 6; time++) expect((await openSecret(id, randomToken())).json()).toEqual({ error: "gone" });
      const replies = [
        await postJson("/api/withdraw", { followToken: randomToken() }, { id }),
        await postJson("/api/received", { readerToken: randomToken() }, { id }),
        await call("/api/download", { id, origin: null, headers: { Authorization: `Bearer ${randomToken()}` } }),
        await call("/api/new/file/parts/1", { id, method: "PUT", body: new Uint8Array(1000), headers: { "Content-Length": "1000" } }),
        await call("/api/new/file/complete", { id, method: "POST" }),
      ];
      expect(replies.map(({ json }) => json())).toEqual([{ state: "gone" }, { erased: false }, { error: "gone" }, { error: "gone" }, { error: "gone" }]);
      expect(await contents(id)).toEqual(before);
    }
  });

  it("reçoit son adresse du serveur, quoi qu'on lui demande : un vieux lien ne ressert jamais", async () => {
    const wanted = newSecretId();
    const { response, json } = await postJson("/api/new/request", { ...(await newRequest()).sealed, id: wanted });
    expect(response.status).toBe(201);
    expect((json() as CreatedResponse).id).not.toBe(wanted);
    expect(await status(wanted)).toEqual({ state: "gone" });
  });

  it("refuse tout ce qui n'a pas exactement la forme attendue", async () => {
    const good = { ownerHash: randomToken(), answerHash: randomToken(), invitation: random(INVITATION_BYTES), keyring: random(KEYRING_BYTES) };
    expect((await postJson("/api/new/request", good)).response.status).toBe(201);
    const wrong = [
      {},
      { ...good, ownerHash: "court" },
      { ...good, answerHash: undefined },
      { ...good, invitation: random(INVITATION_BYTES + 1) },
      { ...good, keyring: random(KEYRING_BYTES - 1) },
      { ...good, keyring: "é".repeat(KEYRING_BYTES) },
      { ...good, invitation: [1, 2, 3] },
    ];
    for (const body of wrong) expect((await postJson("/api/new/request", body)).response.status, JSON.stringify(body)).toBe(400);

    const request = await createRequest();
    const { token } = await answerToken(request.requestKey);
    for (const body of [{}, { token }, { answer: random(ANSWER_BYTES) }, { token, answer: random(ANSWER_BYTES - 1) }, { token: 1, answer: random(ANSWER_BYTES) }]) {
      expect((await postJson("/api/request/answer", body, { id: request.id })).response.status).toBe(400);
    }
    for (const path of ["collect", "cancel", "unlock"]) expect((await postJson(`/api/request/${path}`, { token: "court" }, { id: request.id })).response.status, path).toBe(400);
    // Sans dire laquelle, ou depuis un autre site : refusé aussi.
    expect((await call("/api/request/status")).response.status).toBe(400);
    expect((await postJson("/api/request/cancel", { token: randomToken() }, { id: request.id, origin: "https://ailleurs.example" })).response.status).toBe(403);
    expect(await status(request.id)).toMatchObject({ state: "waiting" });
  });

  it("rend le double de sa clé à qui a la passkey ou la phrase, avant comme après la réponse", async () => {
    const request = await createRequest();
    const [forPasskey, forPhrase, phrase] = [random(SPARE_KEY_BYTES), random(SPARE_KEY_BYTES), randomToken()];
    expect((await keepSpare(request, { kind: "passkey", spareKey: forPasskey })).json()).toEqual({ state: "kept" });
    expect((await keepSpare(request, { kind: "passphrase", spareKey: forPhrase, tokenHash: await hashOf(phrase) })).json()).toEqual({ state: "kept" });
    // Le double de la phrase ne se montre jamais sans son jeton : on pourrait sinon essayer des phrases chez soi.
    const waiting = { state: "waiting", expiresAt: request.expiresAt, passkey: forPasskey, passphrase: true };
    expect(await status(request.id)).toEqual({ ...waiting, invitation: request.sealed.invitation });
    expect((await collect(request)).json()).toEqual({ ...waiting, keyring: request.sealed.keyring });
    await answer(request, random(ANSWER_BYTES));
    expect(await status(request.id)).toEqual({ state: "answered", passkey: forPasskey, passphrase: true });
    for (let time = 0; time < 2; time++) expect((await unlock(request, phrase)).json()).toEqual({ state: "unlocked", spareKey: forPhrase });
    // Remplacé, l'ancien double n'existe plus.
    const other = random(SPARE_KEY_BYTES);
    await keepSpare(request, { kind: "passkey", spareKey: other });
    expect(await status(request.id)).toMatchObject({ passkey: other });
  });

  it("efface le double de la phrase au cinquième jeton faux, sans toucher à la demande ni au reste", async () => {
    const request = await createRequest();
    const phrase = randomToken();
    const forPasskey = random(SPARE_KEY_BYTES);
    await keepSpare(request, { kind: "passkey", spareKey: forPasskey });
    await keepSpare(request, { kind: "passphrase", spareKey: random(SPARE_KEY_BYTES), tokenHash: await hashOf(phrase) });
    const { alarm } = await contents(request.id);
    for (let left = projectConfig.limits.openAttempts - 1; left >= 0; left--) {
      const refused = await unlock(request, randomToken());
      expect(refused.response.status).toBe(403);
      expect(refused.json()).toEqual({ error: "bad-token", attemptsLeft: left });
    }
    // Trop tard, même pour la bonne phrase.
    expect((await unlock(request, phrase)).json()).toEqual({ error: "bad-token", attemptsLeft: 0 });
    // Il n'en reste que de quoi le dire, des deux côtés : la personne comptait peut-être dessus.
    const left = { state: "waiting", expiresAt: request.expiresAt, passkey: forPasskey, passphrase: false };
    expect(await status(request.id)).toEqual({ ...left, invitation: request.sealed.invitation });
    expect((await collect(request)).json()).toEqual({ ...left, keyring: request.sealed.keyring });
    expect((await contents(request.id)).alarm).toBe(alarm);
  });

  it("compte un à un des jetons faux arrivés ensemble, et la bonne phrase arrive alors trop tard", async () => {
    const request = await createRequest();
    const phrase = randomToken();
    await keepSpare(request, { kind: "passphrase", spareKey: random(SPARE_KEY_BYTES), tokenHash: await hashOf(phrase) });
    const attempts = projectConfig.limits.openAttempts;
    const replies = await inside(request.id, (box) => Promise.all(Array.from({ length: attempts * 4 }, () => box.unlockRequest(randomToken()))));
    // Dans un ordre ou dans l'autre : 4, 3, 2, 1, puis 0 pour toutes les autres.
    const left = replies.map((reply) => (reply.status === "bad-token" ? reply.attemptsLeft : null)).toSorted((a, b) => Number(b) - Number(a));
    expect(left).toEqual(Array.from(replies, (_, index) => Math.max(attempts - 1 - index, 0)));
    expect((await unlock(request, phrase)).json()).toEqual({ error: "bad-token", attemptsLeft: 0 });
  });

  it("refuse pareil la bonne phrase et une fausse quand l'objet ne peut plus rien écrire", async () => {
    // Seule la bonne répondrait sinon encore, et une fausse, que rien ne compte, se recommencerait sans fin.
    const request = await createRequest();
    const [phrase, spareKey] = [randomToken(), random(SPARE_KEY_BYTES)];
    await keepSpare(request, { kind: "passphrase", spareKey, tokenHash: await hashOf(phrase) });
    const allowWrites = await refuseWrites(request.id);
    for (const token of [randomToken(), phrase]) {
      const refused = await unlock(request, token);
      expect([refused.response.status, refused.json()]).toEqual([503, { error: "unavailable" }]);
    }
    allowWrites();
    expect((await unlock(request, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: 4 });
    expect((await unlock(request, phrase)).json()).toEqual({ state: "unlocked", spareKey });
  });

  it("n'écrit rien pour un double déjà là, et ne rend pas ses essais à la même phrase", async () => {
    const request = await createRequest();
    const passkey = { kind: "passkey", spareKey: random(SPARE_KEY_BYTES) };
    const tokenHash = await hashOf(randomToken());
    // Chiffré deux fois, le double d'une même phrase ne se ressemble pas : on la reconnaît à l'empreinte de son jeton.
    const samePhrase = () => ({ kind: "passphrase", spareKey: random(SPARE_KEY_BYTES), tokenHash });
    await keepSpare(request, passkey);
    await keepSpare(request, samePhrase());
    for (const attemptsLeft of [4, 3]) expect((await unlock(request, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft });
    const before = await contents(request.id);
    const allowWrites = await refuseWrites(request.id);
    for (const spare of [passkey, samePhrase()]) expect((await keepSpare(request, spare)).json()).toEqual({ state: "kept" });
    allowWrites();
    expect(await contents(request.id)).toEqual(before);
    expect((await unlock(request, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: 2 });
  });

  it("ne reprend pas une phrase dont les essais sont épuisés, seulement une autre", async () => {
    const request = await createRequest();
    const [spent, other] = [randomToken(), randomToken()];
    await depositPhrase(request, spent);
    for (let attempt = 0; attempt < 5; attempt++) await unlock(request, randomToken());
    const again = await depositPhrase(request, spent);
    // Dire « gardé » serait faux : la personne fermerait sa page en comptant dessus.
    expect([again.response.status, again.json()]).toEqual([409, { error: "conflict" }]);
    expect(await status(request.id)).toMatchObject({ passphrase: false });
    expect((await depositPhrase(request, other)).json()).toEqual({ state: "kept" });
    expect((await unlock(request, other)).json()).toMatchObject({ state: "unlocked" });
    // Même après une autre, qui reste en place.
    expect((await depositPhrase(request, spent)).json()).toEqual({ error: "conflict" });
    expect((await unlock(request, other)).json()).toMatchObject({ state: "unlocked" });
  });

  it("rend à une phrase qui revient les essais qui lui restaient, même si d'autres l'ont remplacée entre-temps", async () => {
    const request = await createRequest();
    const phrases = [randomToken(), randomToken(), randomToken()];
    // Un essai faux sur chacune, à chaque tour : au cinquième, elles n'en ont plus.
    for (const attemptsLeft of [4, 3, 2, 1, 0]) {
      for (const phrase of phrases) {
        expect((await depositPhrase(request, phrase)).json()).toEqual({ state: "kept" });
        expect((await unlock(request, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft });
      }
    }
    for (const phrase of phrases) expect((await depositPhrase(request, phrase)).json()).toEqual({ error: "conflict" });
  });

  it("n'écrit pas plus de cent quarante fois pour les doubles d'une même demande, dépôts et essais compris", async () => {
    const request = await createRequest();
    const { token } = await ownerToken(request.ownerKey);
    const phrase = randomToken();
    const spareKey = random(SPARE_KEY_BYTES);
    const tokenHash = await hashOf(phrase);
    await runInDurableObject(stubFor(request.id), async (box: SecretBox, { storage }) => {
      const put = vi.spyOn(storage.kv, "put");
      const depositPasskey = () => box.keepSpareKey(token, { kind: "passkey", spareKey: random(SPARE_KEY_BYTES) });
      await box.keepSpareKey(token, { kind: "passphrase", spareKey, tokenHash });
      for (let deposit = 2; deposit <= 135; deposit++) expect(await depositPasskey()).toEqual({ status: "kept" });
      // Il reste de quoi faire les cinq essais de la phrase, et rien d'autre.
      expect(await depositPasskey()).toEqual({ status: "conflict" });
      for (let time = 0; time < 4; time++) expect(await box.unlockRequest(phrase)).toEqual({ status: "unlocked", spareKey });
      expect(await box.unlockRequest(randomToken())).toEqual({ status: "bad-token", attemptsLeft: 0 });
      expect(await box.unlockRequest(phrase)).toEqual({ status: "bad-token", attemptsLeft: 0 });
      expect(put).toHaveBeenCalledTimes(140);
    });
    // La demande, elle, attend toujours, et dit que cette phrase n'ouvre plus rien.
    expect(await status(request.id)).toMatchObject({ state: "waiting", passphrase: false });
    expect((await answer(request, random(ANSWER_BYTES))).json()).toEqual({ state: "answered" });
  });

  it("n'écrit qu'une fois par double déposé et par jeton faux, sans remettre l'alarme à la même heure", async () => {
    const request = await createRequest();
    const { token } = await ownerToken(request.ownerKey);
    const { alarm } = await contents(request.id);
    await runInDurableObject(stubFor(request.id), async (box: SecretBox, { storage }) => {
      const setAlarm = vi.spyOn(storage, "setAlarm");
      await box.keepSpareKey(token, { kind: "passkey", spareKey: random(SPARE_KEY_BYTES) });
      await box.keepSpareKey(token, { kind: "passphrase", spareKey: random(SPARE_KEY_BYTES), tokenHash: await hashOf(randomToken()) });
      await box.unlockRequest(randomToken());
      // Chaque remise compterait comme une écriture : un script viderait celles du jour deux fois plus vite.
      expect(setAlarm).not.toHaveBeenCalled();
    });
    expect((await contents(request.id)).alarm).toBe(alarm);
  });

  it("ne garde de double que de qui a le lien privé, et n'en garde plus aucun une fois la demande finie", async () => {
    const request = await createRequest();
    const spare = { kind: "passkey", spareKey: random(SPARE_KEY_BYTES) };
    const { token: answering } = await answerToken(request.requestKey);
    expect((await postJson("/api/request/spare-key", { token: answering, ...spare }, { id: request.id })).json()).toEqual({ error: "bad-token" });
    const wrong = [
      { ...spare, token: "court" },
      { ...spare, spareKey: random(SPARE_KEY_BYTES + 1) },
      { ...spare, kind: "autre" },
      { kind: "passphrase", spareKey: spare.spareKey },
      { kind: "passphrase", spareKey: spare.spareKey, tokenHash: "court" },
    ];
    for (const body of wrong) expect((await keepSpare(request, body)).response.status, JSON.stringify(body)).toBe(400);
    expect(await status(request.id)).toEqual({ state: "waiting", expiresAt: request.expiresAt, invitation: request.sealed.invitation });

    await keepSpare(request, spare);
    await cancel(request);
    const gone = { state: "gone", reason: "cancelled" };
    expect((await keepSpare(request, spare)).json()).toEqual(gone);
    expect((await unlock(request, randomToken())).json()).toEqual(gone);
    expect(JSON.stringify(await contents(request.id))).not.toContain(spare.spareKey);
    const nowhere = newSecretId();
    expect((await postJson("/api/request/unlock", { token: randomToken() }, { id: nowhere })).json()).toEqual({ state: "gone" });
    expect(await footprint(stubFor(nowhere))).toEqual(NOTHING);
  });

  it("s'efface quand on la signale, réponse comprise, et ne garde alors plus rien d'elle", async () => {
    const operations = new Operations(createExecutionContext(), env);
    const waiting = await createRequest();
    expect(await operations.neutralize(waiting.id)).toEqual({ erased: true, reason: "cancelled" });
    expect(await operations.neutralize(waiting.id)).toEqual({ erased: false, reason: "cancelled" });

    const answered = await createRequest();
    await answer(answered, random(ANSWER_BYTES));
    expect(await operations.neutralize(answered.id)).toEqual({ erased: true, reason: "cancelled" });
    expect((await collect(answered)).json()).toEqual({ state: "gone", reason: "cancelled" });
  });
});
