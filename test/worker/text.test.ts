import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decryptText, deriveSecretKeys, encryptText, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import { type CreatedResponse, isSecretId, newSecretId, type OpenResponse, type StatusResponse } from "../../src/shared/protocol";
import { call, createTextSecret, expireNow, openSecret, postJson, randomToken, storedState, stubFor } from "./support";

const key = (id: string) => projectConfig.storage.textPrefix + id;
const status = (id: string) => call(`/api/status/${id}`, { origin: null });

describe("secret texte", () => {
  it("s'ouvre une seule fois, puis disparaît de R2", async () => {
    const secret = await createTextSecret("le code du portail : 4721");
    expect(await env.BLOBS.head(key(secret.id))).not.toBeNull();

    const first = await openSecret(secret.id, secret.token);
    expect(first.response.status).toBe(200);
    const opened = first.json() as OpenResponse;
    if (opened.kind !== "text") throw new Error("texte attendu");
    expect(await decryptText(secret, fromBase64Url(opened.ciphertext))).toBe("le code du portail : 4721");

    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
    const second = await openSecret(secret.id, secret.token);
    expect(second.response.status).toBe(404);
    expect(second.json()).toEqual({ error: "gone", reason: "opened" });
  });

  it("renvoie l'identifiant du secret et l'échéance demandée", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const before = Date.now();
    const { response, json } = await postJson("/api/new/text", {
      tokenHash: keys.tokenHash,
      ttlSeconds: 7 * 24 * 3600,
      ciphertext: toBase64Url(await encryptText(keys, "x")),
    });
    expect(response.status).toBe(201);
    const { id, expiresAt } = json() as CreatedResponse;
    expect(isSecretId(id)).toBe(true);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 7 * 24 * 3600 * 1000);
    expect(expiresAt).toBeLessThan(before + 7 * 24 * 3600 * 1000 + 60_000);
  });

  it("se détruit après cinq jetons faux, même si le bon arrive ensuite", async () => {
    const secret = await createTextSecret("à protéger");
    for (const attemptsLeft of [4, 3, 2, 1, 0]) {
      const wrong = await openSecret(secret.id, randomToken());
      expect(wrong.response.status).toBe(403);
      expect(wrong.json()).toEqual({ error: "bad-token", attemptsLeft });
    }
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "attempts" });
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
  });

  it("ne donne le texte qu'à une seule de deux ouvertures simultanées", async () => {
    const secret = await createTextSecret("une seule lecture");
    const results = await Promise.all([openSecret(secret.id, secret.token), openSecret(secret.id, secret.token)]);
    expect(results.map((result) => result.response.status).sort()).toEqual([200, 404]);
  });

  it("est effacé à l'échéance par l'alarme", async () => {
    const secret = await createTextSecret("éphémère");
    await expireNow(secret.id);
    expect(await runDurableObjectAlarm(stubFor(secret.id))).toBe(true);
    expect(await storedState(secret.id)).toBe("gone");
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
    // Le destinataire saura qu'il a expiré sans être lu : pas de fausse alerte.
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "expired" });
  });

  it("ne laisse jamais un vieux lien resservir, même une fois sa trace effacée", async () => {
    const secret = await createTextSecret("l'original");
    // Quelqu'un a gardé le lien : il en connaît la clé et l'identifiant, et dépose autre chose.
    const reuse = async () => {
      const { response, json } = await postJson("/api/new/text", {
        id: secret.id,
        tokenHash: secret.tokenHash,
        ttlSeconds: 3600,
        ciphertext: toBase64Url(await encryptText(secret, "piégé")),
      });
      expect(response.status).toBe(201);
      return (json() as CreatedResponse).id;
    };

    const whileWaiting = await reuse();
    const opened = (await openSecret(secret.id, secret.token)).json() as OpenResponse;
    if (opened.kind !== "text") throw new Error("texte attendu");
    expect(await decryptText(secret, fromBase64Url(opened.ciphertext))).toBe("l'original");

    const onceOpened = await reuse();
    expect((await status(secret.id)).json()).toEqual({ state: "gone", reason: "opened" });

    await expireNow(secret.id);
    expect(await runDurableObjectAlarm(stubFor(secret.id))).toBe(true);
    const onceForgotten = await reuse();
    expect((await status(secret.id)).json()).toEqual({ state: "gone" });
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone" });
    // Chaque dépôt a reçu sa propre adresse, à faire connaître par un nouveau lien.
    expect(new Set([secret.id, whileWaiting, onceOpened, onceForgotten]).size).toBe(4);
  });

  it("ne remplace pas un secret, même si le hasard donnait deux fois la même adresse", async () => {
    const secret = await createTextSecret("premier");
    const second = { id: secret.id, tokenHash: randomToken(), ttlSeconds: 3600, ciphertext: new Uint8Array(TEXT_CIPHERTEXT_BYTES) };
    expect(await stubFor(secret.id).createText(second)).toEqual({ status: "conflict" });
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
    expect(await stubFor(secret.id).createText(second)).toEqual({ status: "conflict" });
  });

  it("refuse les demandes de création invalides", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const valid = {
      tokenHash: keys.tokenHash,
      ttlSeconds: 3600,
      ciphertext: toBase64Url(await encryptText(keys, "x")),
    };
    for (const invalid of [
      { ...valid, tokenHash: "pas-un-jeton" },
      { ...valid, ttlSeconds: 60 },
      { ...valid, ciphertext: "a+b/" },
      { ...valid, ciphertext: toBase64Url(new Uint8Array(100)) },
    ]) {
      expect((await postJson("/api/new/text", invalid)).response.status).toBe(400);
    }
    // Rien n'a été créé : la demande valide passe ensuite.
    expect((await postJson("/api/new/text", valid)).response.status).toBe(201);
  });
});

describe("état d'un secret avant ouverture", () => {
  it("dit qu'un texte attend, avec son échéance, sans rien consommer", async () => {
    const before = Date.now();
    const secret = await createTextSecret("toujours là", 3600);
    for (let check = 0; check < 3; check++) {
      const { response, json } = await status(secret.id);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const body = json() as StatusResponse;
      if (body.state !== "sealed") throw new Error("secret scellé attendu");
      expect(body.kind).toBe("text");
      expect(body.size).toBeNull();
      expect(body.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000);
    }
    // Les vérifications n'ont rien coûté : le secret s'ouvre, puis disparaît.
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
    // Une question, pas une action : toujours 200, l'état est dans la réponse.
    const after = await status(secret.id);
    expect(after.response.status).toBe(200);
    expect(after.json()).toEqual({ state: "gone", reason: "opened" });
  });

  it("ne connaît ni un identifiant inconnu, ni un secret expiré", async () => {
    expect((await status(newSecretId())).json()).toEqual({ state: "gone" });
    const secret = await createTextSecret("bientôt périmé");
    await expireNow(secret.id);
    expect((await status(secret.id)).json()).toEqual({ state: "gone", reason: "expired" });
    // Lire l'état n'a rien effacé : c'est l'ouverture qui constate l'échéance.
    expect(await storedState(secret.id)).toBe("ready");
  });

  it("ne rend pas d'essai à une phrase de passe refusée", async () => {
    const secret = await createTextSecret("compté");
    await openSecret(secret.id, randomToken());
    await status(secret.id);
    expect((await openSecret(secret.id, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: 3 });
  });
});
