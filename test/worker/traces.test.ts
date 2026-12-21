/**
 * Ce qui reste dans le stockage après un secret détruit ou un faux lien visité.
 * Cloudflare garde un objet tant que quelque chose y est écrit, et l'offre gratuite
 * s'arrête à 5 Go en tout : une trace inutile finirait par bloquer le service.
 */
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { call, createTextSecret, expireNow, openSecret, randomToken, storedState, stubFor } from "./support";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTHING = { tables: [], alarm: null };

/** Les tables et l'alarme d'un objet : ni l'une ni l'autre, s'il ne contient rien. */
function footprint(stub: DurableObjectStub<Rpc.DurableObjectBranded>) {
  return runInDurableObject(stub, async (_instance, state) => ({
    tables: state.storage.sql.exec<{ name: string }>("SELECT name FROM sqlite_master").toArray().map(({ name }) => name),
    alarm: await state.storage.getAlarm(),
  }));
}

/** Pour ce secret, R2 refuse d'effacer, ou se remet à répondre. */
async function setDeleteFails(id: string, fails: boolean): Promise<void> {
  const { BLOBS } = env;
  const broken = { get: (key: string) => BLOBS.get(key), delete: () => Promise.reject(new Error("R2 ne répond pas")) };
  await runInDurableObject(stubFor(id), (instance) => {
    Object.assign(instance, { env: { ...env, BLOBS: fails ? broken : BLOBS } });
  });
}

describe("traces laissées dans le stockage", () => {
  it("n'écrit rien pour un lien inconnu, quoi qu'on lui demande", async () => {
    const id = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    const answers = [
      await call(`/api/status/${id}`, { origin: null }),
      await openSecret(id, randomToken()),
      await call(`/api/download/${id}`, { headers: { Authorization: `Bearer ${randomToken()}` } }),
      await call(`/api/new/file/${id}/parts/1`, { method: "PUT", headers: { "Content-Length": "4" }, body: new Uint8Array(4) }),
      await call(`/api/new/file/${id}/complete`, { method: "POST" }),
    ];
    expect(answers.map(({ response }) => response.status)).toEqual([200, 404, 404, 404, 404]);
    expect(await footprint(stubFor(id))).toEqual(NOTHING);
  });

  it("dit pendant 30 jours pourquoi un secret n'est plus là, puis n'en garde rien", async () => {
    const keys = await createTextSecret("lu une fois");
    const stub = stubFor(keys.id);
    const openedAt = Date.now();
    await openSecret(keys.id, keys.token);

    // Le terme tombe à minuit UTC : l'heure de l'ouverture ne s'en déduit pas.
    const { alarm } = await footprint(stub);
    if (alarm === null) throw new Error("terme attendu");
    expect(alarm % DAY_MS).toBe(0);
    expect(alarm).toBeGreaterThanOrEqual(openedAt + projectConfig.limits.tombstoneSeconds * 1000);
    expect(alarm).toBeLessThanOrEqual(Date.now() + projectConfig.limits.tombstoneSeconds * 1000 + DAY_MS);

    // Une alarme venue trop tôt n'efface rien.
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await openSecret(keys.id, keys.token)).json()).toEqual({ error: "gone", reason: "opened" });

    await expireNow(keys.id);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await footprint(stub)).toEqual(NOTHING);
    expect((await call(`/api/status/${keys.id}`, { origin: null })).json()).toEqual({ state: "gone" });
    // Répondre à ce vieux lien n'a rien réécrit.
    expect(await footprint(stub)).toEqual(NOTHING);
  });

  it("recommence à effacer le contenu tant que R2 ne répond pas", async () => {
    const keys = await createTextSecret("à effacer");
    const stub = stubFor(keys.id);
    const key = projectConfig.storage.textPrefix + keys.id;
    await setDeleteFails(keys.id, true);
    expect((await openSecret(keys.id, keys.token)).response.status).toBe(200);

    // Fermé à la lecture, mais encore dans R2 : un essai après une minute, puis un par
    // heure, autant qu'il en faut. Plus souvent, une panne épuiserait le quota d'écritures.
    for (const minutes of [1, ...Array<number>(9).fill(60)]) {
      expect(await storedState(keys.id)).toBe("gone");
      expect(await env.BLOBS.head(key)).not.toBeNull();
      const { alarm } = await footprint(stub);
      expect(Math.round(((alarm ?? 0) - Date.now()) / 60_000)).toBe(minutes);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
    }

    await setDeleteFails(keys.id, false);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await env.BLOBS.head(key)).toBeNull();
    expect((await footprint(stub)).alarm).toBeGreaterThan(Date.now() + DAY_MS);
  });

  it("n'écrit rien dans le compteur du jour pour une création refusée", async () => {
    const budget = env.DAILY_BUDGET.get(env.DAILY_BUDGET.idFromName("jour sans création"));
    expect(await budget.reserve(1, { creations: 0, bytes: 1 })).toBe(false);
    expect(await footprint(budget)).toEqual(NOTHING);
  });
});
