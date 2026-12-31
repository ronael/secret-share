/**
 * Ce qui reste dans le stockage après un secret détruit ou un faux lien visité.
 * Cloudflare garde un objet tant que quelque chose y est écrit, et l'offre gratuite
 * s'arrête à 5 Go en tout : une trace inutile finirait par bloquer le service.
 */
import { createExecutionContext, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { newSecretId } from "../../src/shared/protocol";
import { sha256 } from "../../src/worker/digest";
import { Operations } from "../../src/worker/operations";
import { afterAnswers } from "./after-answers";
import {
  breakStorage,
  call,
  confirmReceived,
  contents,
  createTextSecret,
  expireNow,
  expireUnnoticed,
  footprint,
  NOTHING,
  openSecret,
  randomToken,
  readOnce,
  refuseWrites,
  replaceStorage,
  type StoredSecret,
  storedState,
  stubFor,
  withdraw,
} from "./support";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Une page lit le secret et le confirme pendant que R2 n'efface rien, puis R2 se remet à répondre. */
async function readWhileStorageFails({ id, token }: StoredSecret): Promise<void> {
  const page = randomToken();
  await openSecret(id, token, page);
  await breakStorage(id, "delete");
  expect((await confirmReceived(id, page)).json()).toEqual({ erased: false });
  await breakStorage(id);
}

/** Tout ce qui demande où en est un secret, et ce qu'il répond d'un secret fini pour cette raison. */
const asksAbout = (reason: string): [ask: (secret: StoredSecret) => Promise<unknown>, answer: object][] => [
  [async ({ id }) => (await call("/api/status", { id, origin: null })).json(), { state: "gone", reason }],
  [async ({ id, token }) => (await openSecret(id, token)).json(), { error: "gone", reason }],
  [async ({ id }) => (await call("/api/download", { id, headers: { Authorization: `Bearer ${randomToken()}` } })).json(), { error: "gone", reason }],
  [async ({ id, followToken }) => (await withdraw(id, followToken)).json(), { state: "gone", reason }],
  [({ id }) => new Operations(createExecutionContext(), env).neutralize(id), { erased: false, reason }],
];

describe("traces laissées dans le stockage", () => {
  it("ne range dans l'objet que des empreintes, une taille et une échéance : le contenu, même chiffré, n'y entre jamais", async () => {
    // Cloudflare garde trente jours l'historique d'un objet : ce qui y entre y reste, même effacé aussitôt.
    const secret = await createTextSecret("jamais dans l'objet");
    const { id, token, tokenHash } = secret;
    const sealed = { state: "ready", kind: "text", key: `t/${id}`, tokenHash, followHash: expect.any(String), size: 65_564, attemptsLeft: 5, deadline: expect.any(Number) };
    expect((await contents(id)).records).toEqual([["record", sealed]]);
    const page = randomToken();
    await openSecret(id, token, page);
    expect((await contents(id)).records).toEqual([["record", { ...sealed, state: "opened", readerHash: expect.any(String), refused: [] }]]);
    // Une fois lu : ni sa nature, ni sa taille, ni l'heure.
    await confirmReceived(id, page);
    const { records, alarm } = await contents(id);
    expect(records).toEqual([["record", { state: "gone", cleanup: null, reason: "opened", readerHash: null, deadline: alarm }]]);
    // Et rien dans une table à part : ces deux-là sont celles du runtime, pour les enregistrements et l'alarme.
    expect((await footprint(stubFor(id))).tables).toEqual(["_cf_KV", "_cf_METADATA"]);
  });

  it("ne garde d'une phrase fausse qu'une empreinte où personne ne peut la chercher, même avec le lien", async () => {
    // Une phrase fausse est parfois un autre mot de passe de la même personne.
    const { id } = await createTextSecret("tapé de travers");
    const [wrong, ...pages] = [randomToken(), randomToken(), randomToken()];
    for (const page of pages) await openSecret(id, wrong, page);
    const [[, record] = []] = (await contents(id)).records;
    expect(record).toMatchObject({ attemptsLeft: 3, refused: [expect.stringMatching(/^[\w-]{43}$/), expect.stringMatching(/^[\w-]{43}$/)] });
    // Le même jeton faux n'y laisse pas la même empreinte : elle dépend du jeton de la page, que rien ne garde.
    const { refused } = record as { refused: string[] };
    expect(new Set(refused).size).toBe(2);
    for (const token of [wrong, ...pages]) {
      for (const trace of [token, toBase64Url(await sha256(fromBase64Url(token)))]) expect(JSON.stringify(record)).not.toContain(trace);
    }
  });

  it("n'écrit rien pour un lien inconnu, quoi qu'on lui demande", async () => {
    const id = newSecretId();
    const answers = [
      await call("/api/status", { id, origin: null }),
      await openSecret(id, randomToken()),
      await confirmReceived(id, randomToken()),
      await withdraw(id, randomToken()),
      await call("/api/download", { id, headers: { Authorization: `Bearer ${randomToken()}` } }),
      await call("/api/new/file/parts/1", { id, method: "PUT", headers: { "Content-Length": "4" }, body: new Uint8Array(4) }),
      await call("/api/new/file/complete", { id, method: "POST" }),
    ];
    expect(answers.map(({ response }) => response.status)).toEqual([200, 404, 200, 200, 404, 404, 404]);
    expect(await footprint(stubFor(id))).toEqual(NOTHING);
  });

  it("dit pendant 30 jours pourquoi un secret n'est plus là, puis n'en garde rien", async () => {
    const secret = await createTextSecret("lu une fois");
    const stub = stubFor(secret.id);
    const openedAt = Date.now();
    await readOnce(secret);

    // Le terme tombe à minuit UTC : l'heure de l'ouverture ne s'en déduit pas.
    const { alarm } = await footprint(stub);
    if (alarm === null) throw new Error("terme attendu");
    expect(alarm % DAY_MS).toBe(0);
    expect(alarm).toBeGreaterThanOrEqual(openedAt + 30 * DAY_MS);
    expect(alarm).toBeLessThanOrEqual(Date.now() + 31 * DAY_MS);

    // Une alarme venue trop tôt n'efface rien.
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "opened" });

    await expireNow(secret.id);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await footprint(stub)).toEqual(NOTHING);
    expect((await call("/api/status", { id: secret.id, origin: null })).json()).toEqual({ state: "gone" });
    // Répondre à ce vieux lien n'a rien réécrit.
    expect(await footprint(stub)).toEqual(NOTHING);
  });

  it("recommence à effacer le contenu tant que R2 ne répond pas", async () => {
    const secret = await createTextSecret("à effacer");
    const stub = stubFor(secret.id);
    const key = projectConfig.storage.textPrefix + secret.id;
    await breakStorage(secret.id, "delete");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    // La page ne dira pas « effacé » : ce n'est pas encore vrai.
    expect((await confirmReceived(secret.id, page)).json()).toEqual({ erased: false });

    // Qui demande pendant la panne où en est le secret ne repousse pas l'essai suivant d'une heure.
    expect((await call("/api/status", { id: secret.id, origin: null })).json()).toEqual({ state: "gone", reason: "opened" });

    // Fermé à la lecture, mais encore dans R2 : un essai après une minute, puis un par
    // heure, autant qu'il en faut. Plus souvent, une panne épuiserait le quota d'écritures.
    for (const minutes of [1, ...Array<number>(9).fill(60)]) {
      expect(await storedState(secret.id)).toBe("gone");
      expect(await env.BLOBS.head(key)).not.toBeNull();
      const { alarm } = await footprint(stub);
      expect(Math.round(((alarm ?? 0) - Date.now()) / 60_000)).toBe(minutes);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
    }

    await breakStorage(secret.id);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await env.BLOBS.head(key)).toBeNull();
    expect((await footprint(stub)).alarm).toBeGreaterThan(Date.now() + DAY_MS);
  });

  it("efface le contenu à l'échéance même quand l'objet ne peut plus rien écrire", async () => {
    // Quota d'écritures du jour épuisé : la pierre tombale attendra, l'effacement non.
    const secret = await createTextSecret("à effacer");
    const stub = stubFor(secret.id);
    await expireNow(secret.id);
    await runInDurableObject(stub, (instance) => {
      Object.assign(instance, {
        save: () => {
          throw new Error("quota épuisé");
        },
      });
    });
    await expect(runDurableObjectAlarm(stub)).rejects.toThrow("quota épuisé");
    expect(await env.BLOBS.head(projectConfig.storage.textPrefix + secret.id)).toBeNull();
    expect((await call("/api/status", { id: secret.id, origin: null })).json()).toEqual({ state: "gone", reason: "expired" });
  });

  it("efface de même, sans rien pouvoir écrire, un contenu lu que R2 avait gardé", async () => {
    const secret = await createTextSecret("lu pendant une panne de R2");
    await readWhileStorageFails(secret);
    await refuseWrites(secret.id);
    await expect(runDurableObjectAlarm(stubFor(secret.id))).rejects.toThrow("quota épuisé");
    expect(await env.BLOBS.head(projectConfig.storage.textPrefix + secret.id)).toBeNull();
  });

  it("efface un secret échu au premier appel, quel qu'il soit, si l'alarme y a renoncé, et répond la même chose", async () => {
    for (const [index, [ask, answer]] of asksAbout("expired").entries()) {
      const secret = await createTextSecret("jamais lu");
      await expireUnnoticed(secret.id);
      // Si rien ne peut encore s'écrire, il reste là, et ce n'est pas une panne à annoncer.
      const allowWrites = await refuseWrites(secret.id);
      expect(await ask(secret), `appel ${index}`).toEqual(answer);
      expect(await storedState(secret.id), `appel ${index}`).toBe("ready");
      allowWrites();
      for (let time = 0; time < 2; time++) expect(await ask(secret), `appel ${index}`).toEqual(answer);
      await afterAnswers.done();
      const { records, alarm } = await contents(secret.id);
      expect(records, `appel ${index}`).toEqual([["record", { state: "gone", cleanup: null, reason: "expired", readerHash: null, deadline: alarm }]]);
      expect(await env.BLOBS.head(projectConfig.storage.textPrefix + secret.id), `appel ${index}`).toBeNull();
    }
  });

  it("reprend au premier appel, quel qu'il soit, l'effacement d'un contenu lu que R2 avait gardé, si l'alarme y a renoncé", async () => {
    for (const [index, [ask, answer]] of asksAbout("opened").entries()) {
      const secret = await createTextSecret("lu pendant une panne de R2");
      await readWhileStorageFails(secret);
      await runInDurableObject(stubFor(secret.id), (_instance, { storage }) => storage.deleteAlarm());
      expect(await ask(secret), `appel ${index}`).toEqual(answer);
      await afterAnswers.done();
      expect(await env.BLOBS.head(projectConfig.storage.textPrefix + secret.id), `appel ${index}`).toBeNull();
      const { records, alarm } = await contents(secret.id);
      expect(records, `appel ${index}`).toEqual([["record", { state: "gone", cleanup: null, reason: "opened", readerHash: null, deadline: alarm }]]);
    }
  });

  it("n'attend pas R2 pour dire qu'un secret n'est plus là : le contenu finit de partir après la réponse", async () => {
    const { BLOBS } = env;
    const fates = [["expired", ({ id }: StoredSecret) => expireUnnoticed(id)], ["opened", readWhileStorageFails]] as const;
    for (const [reason, end] of fates) {
      for (const [index, [ask, answer]] of asksAbout(reason).entries()) {
        const secret = await createTextSecret("R2 se fait attendre");
        await end(secret);
        // Muet tant que la réponse n'est pas là. Au bout de dix secondes, il répond quand même : un appel qui l'attendrait finirait.
        const storage = { mayAnswer: false, hasAnswered: false };
        await replaceStorage(secret.id, {
          async delete(key: string) {
            const patience = performance.now() + 10_000;
            while (!storage.mayAnswer && performance.now() < patience) await scheduler.wait(1);
            await BLOBS.delete(key);
            storage.hasAnswered = true;
          },
        });
        expect(await ask(secret), `${reason}, appel ${index}`).toEqual(answer);
        expect(storage.hasAnswered, `${reason}, appel ${index}`).toBe(false);
        // Ce qui ferme l'accès, lui, est déjà écrit.
        expect(await storedState(secret.id), `${reason}, appel ${index}`).toBe("gone");
        storage.mayAnswer = true;
        await afterAnswers.done();
        expect(await BLOBS.head(projectConfig.storage.textPrefix + secret.id), `${reason}, appel ${index}`).toBeNull();
      }
    }
  });

  it("efface de même un secret ouvert et jamais confirmé, puis sa pierre tombale à son terme", async () => {
    const secret = await createTextSecret("ouvert, puis plus de nouvelles");
    const status = async () => (await call("/api/status", { id: secret.id, origin: null })).json();
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    await expireUnnoticed(secret.id);
    expect(await status()).toEqual({ state: "gone", reason: "opened" });
    expect(await storedState(secret.id)).toBe("gone");
    expect((await openSecret(secret.id, secret.token, page)).json()).toEqual({ error: "gone", reason: "unreceived" });

    await afterAnswers.done();
    await expireUnnoticed(secret.id);
    expect(await status()).toEqual({ state: "gone", reason: "opened" });
    await afterAnswers.done();
    expect(await footprint(stubFor(secret.id))).toEqual(NOTHING);
    expect(await status()).toEqual({ state: "gone" });
  });

  it("n'écrit rien dans le compteur du jour pour une création refusée", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour sans création"));
    expect(await budget.reserve(1, { creations: 0, bytes: 1 })).toBe("daily-limit");
    expect(await footprint(budget)).toEqual(NOTHING);
  });
});
