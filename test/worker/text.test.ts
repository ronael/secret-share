import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decryptText, deriveSecretKeys, encryptText, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import type { OpenResponse } from "../../src/shared/protocol";
import { createTextSecret, expireNow, openSecret, postJson, randomToken, storedState, stubFor } from "./support";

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
    expect(second.json()).toEqual({ error: "gone" });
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
    expect((await openSecret(keys.id, keys.token)).response.status).toBe(404);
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
    expect((await openSecret(keys.id, keys.token)).response.status).toBe(404);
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
