import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decryptText, deriveSecretKeys, encryptText, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import type { OpenResponse, StatusResponse } from "../../src/shared/protocol";
import { call, createTextSecret, expireNow, openSecret, postJson, randomToken, storedState, stubFor } from "./support";

const key = (id: string) => projectConfig.storage.textPrefix + id;

describe("secret texte", () => {
  it("s'ouvre une seule fois, puis disparaît de R2", async () => {
    const keys = await createTextSecret("le code du portail : 4721");
    expect(await env.BLOBS.head(key(keys.id))).not.toBeNull();

    const first = await openSecret(keys.id, keys.token);
    expect(first.response.status).toBe(200);
    const opened = first.json() as OpenResponse;
    if (opened.kind !== "text") throw new Error("texte attendu");
    expect(await decryptText(keys, fromBase64Url(opened.ciphertext))).toBe("le code du portail : 4721");

    expect(await env.BLOBS.head(key(keys.id))).toBeNull();
    const second = await openSecret(keys.id, keys.token);
    expect(second.response.status).toBe(404);
    expect(second.json()).toEqual({ error: "gone", reason: "opened" });
  });

  it("renvoie l'échéance demandée", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const before = Date.now();
    const { response, json } = await postJson("/api/new/text", {
      id: keys.id,
      tokenHash: keys.tokenHash,
      ttlSeconds: 7 * 24 * 3600,
      ciphertext: toBase64Url(await encryptText(keys, "x")),
    });
    expect(response.status).toBe(201);
    const { expiresAt } = json() as { expiresAt: number };
    expect(expiresAt).toBeGreaterThanOrEqual(before + 7 * 24 * 3600 * 1000);
    expect(expiresAt).toBeLessThan(before + 7 * 24 * 3600 * 1000 + 60_000);
  });

  it("se détruit après cinq jetons faux, même si le bon arrive ensuite", async () => {
    const keys = await createTextSecret("à protéger");
    for (const attemptsLeft of [4, 3, 2, 1, 0]) {
      const wrong = await openSecret(keys.id, randomToken());
      expect(wrong.response.status).toBe(403);
      expect(wrong.json()).toEqual({ error: "bad-token", attemptsLeft });
    }
    expect((await openSecret(keys.id, keys.token)).json()).toEqual({ error: "gone", reason: "attempts" });
    expect(await env.BLOBS.head(key(keys.id))).toBeNull();
  });

  it("ne donne le texte qu'à une seule de deux ouvertures simultanées", async () => {
    const keys = await createTextSecret("une seule lecture");
    const results = await Promise.all([openSecret(keys.id, keys.token), openSecret(keys.id, keys.token)]);
    expect(results.map((result) => result.response.status).sort()).toEqual([200, 404]);
  });

  it("est effacé à l'échéance par l'alarme", async () => {
    const keys = await createTextSecret("éphémère");
    await expireNow(keys.id);
    expect(await runDurableObjectAlarm(stubFor(keys.id))).toBe(true);
    expect(await storedState(keys.id)).toBe("gone");
    expect(await env.BLOBS.head(key(keys.id))).toBeNull();
    // Le destinataire saura qu'il a expiré sans être lu : pas de fausse alerte.
    expect((await openSecret(keys.id, keys.token)).json()).toEqual({ error: "gone", reason: "expired" });
  });

  it("refuse de recréer un secret sous le même identifiant, même détruit", async () => {
    const keys = await createTextSecret("premier");
    const again = {
      id: keys.id,
      tokenHash: keys.tokenHash,
      ttlSeconds: 3600,
      ciphertext: toBase64Url(await encryptText(keys, "second")),
    };
    expect((await postJson("/api/new/text", again)).response.status).toBe(409);
    await openSecret(keys.id, keys.token);
    expect((await postJson("/api/new/text", again)).response.status).toBe(409);
  });

  it("refuse les demandes de création invalides", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const valid = {
      id: keys.id,
      tokenHash: keys.tokenHash,
      ttlSeconds: 3600,
      ciphertext: toBase64Url(await encryptText(keys, "x")),
    };
    for (const invalid of [
      { ...valid, id: "court" },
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
  const status = (id: string) => call(`/api/status/${id}`, { origin: null });

  it("dit qu'un texte attend, avec son échéance, sans rien consommer", async () => {
    const before = Date.now();
    const keys = await createTextSecret("toujours là", 3600);
    for (let check = 0; check < 3; check++) {
      const { response, json } = await status(keys.id);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const body = json() as StatusResponse;
      if (body.state !== "sealed") throw new Error("secret scellé attendu");
      expect(body.kind).toBe("text");
      expect(body.size).toBeNull();
      expect(body.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000);
    }
    // Les vérifications n'ont rien coûté : le secret s'ouvre, puis disparaît.
    expect((await openSecret(keys.id, keys.token)).response.status).toBe(200);
    // Une question, pas une action : toujours 200, l'état est dans la réponse.
    const after = await status(keys.id);
    expect(after.response.status).toBe(200);
    expect(after.json()).toEqual({ state: "gone", reason: "opened" });
  });

  it("ne connaît ni un identifiant inconnu, ni un secret expiré", async () => {
    expect((await status(toBase64Url(crypto.getRandomValues(new Uint8Array(16))))).json()).toEqual({ state: "gone" });
    const keys = await createTextSecret("bientôt périmé");
    await expireNow(keys.id);
    expect((await status(keys.id)).json()).toEqual({ state: "gone", reason: "expired" });
    // Lire l'état n'a rien effacé : c'est l'ouverture qui constate l'échéance.
    expect(await storedState(keys.id)).toBe("ready");
  });

  it("ne rend pas d'essai à une phrase de passe refusée", async () => {
    const keys = await createTextSecret("compté");
    await openSecret(keys.id, randomToken());
    await status(keys.id);
    expect((await openSecret(keys.id, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: 3 });
  });
});
