import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { deriveSecretKeys, FileDecryptor, FileEncryptor, newMasterSecret, type SecretKeys } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { ENCRYPTED_RECORD_BYTES, PART_BYTES, partCountFor } from "../../src/shared/layout";
import type { OpenResponse, StatusResponse } from "../../src/shared/protocol";
import { call, expireNow, openSecret, postJson, randomToken, storedState, stubFor } from "./support";

const key = (id: string) => projectConfig.storage.filePrefix + id;

function putPart(id: string, partNumber: number, bytes: Uint8Array) {
  return call(`/api/new/file/${id}/parts/${partNumber}`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.byteLength) },
    body: bytes,
  });
}

function download(id: string, token: string) {
  return call(`/api/download/${id}`, { headers: { Authorization: `Bearer ${token}` } });
}

async function startFile(keys: SecretKeys, size: number, partCount = partCountFor(size)) {
  return postJson("/api/new/file", { id: keys.id, tokenHash: keys.tokenHash, ttlSeconds: 3600, size, partCount });
}

/** Données quelconques : le serveur ne voit jamais que des octets chiffrés. */
function opaque(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 65_536) {
    crypto.getRandomValues(bytes.subarray(index, Math.min(index + 65_536, length)));
  }
  return bytes;
}

async function openFile(keys: SecretKeys): Promise<string> {
  const opened = await openSecret(keys.id, keys.token);
  expect(opened.response.status).toBe(200);
  const body = opened.json() as OpenResponse;
  if (body.kind !== "file") throw new Error("fichier attendu");
  return body.downloadToken;
}

describe("secret fichier", () => {
  it("fait l'aller-retour complet, chiffré de bout en bout, puis disparaît", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const content = new TextEncoder().encode("Relevé de compte — confidentiel\n".repeat(5000));
    const file = new Blob([content], { type: "text/plain" });
    const encryptor = new FileEncryptor(keys, file, { name: "relevé.txt", type: "text/plain", size: file.size });

    expect((await startFile(keys, encryptor.ciphertextBytes)).response.status).toBe(201);
    for (let part = 1; part <= encryptor.partCount; part++) {
      expect((await putPart(keys.id, part, await encryptor.encryptPart(part))).response.status).toBe(204);
    }
    const completed = await call(`/api/new/file/${keys.id}/complete`, { method: "POST" });
    expect(completed.response.status).toBe(201);

    const downloadToken = await openFile(keys);
    const transfer = await download(keys.id, downloadToken);
    expect(transfer.response.status).toBe(200);
    expect(transfer.response.headers.get("Content-Type")).toBe("application/octet-stream");

    const decryptor = new FileDecryptor(keys);
    await decryptor.push(transfer.body);
    const result = await decryptor.finish();
    expect(result.header.name).toBe("relevé.txt");
    expect(new Uint8Array(await result.blob.arrayBuffer())).toEqual(content);

    // Transmis en entier : effacé.
    expect(await storedState(keys.id)).toBe("gone");
    expect(await env.BLOBS.head(key(keys.id))).toBeNull();
    expect((await download(keys.id, downloadToken)).response.status).toBe(404);
    expect((await openSecret(keys.id, keys.token)).response.status).toBe(404);
  });

  it("ne s'annonce qu'une fois complet, avec sa taille chiffrée, et plus après l'ouverture", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const content = opaque(150_000);
    const file = new Blob([content]);
    const encryptor = new FileEncryptor(keys, file, { name: "plan.bin", type: "", size: file.size });
    const status = () => call(`/api/status/${keys.id}`, { origin: null });

    expect((await startFile(keys, encryptor.ciphertextBytes)).response.status).toBe(201);
    expect((await status()).json()).toEqual({ state: "gone" });
    for (let part = 1; part <= encryptor.partCount; part++) await putPart(keys.id, part, await encryptor.encryptPart(part));
    expect((await call(`/api/new/file/${keys.id}/complete`, { method: "POST" })).response.status).toBe(201);

    const ready = await status();
    expect(ready.response.status).toBe(200);
    expect(ready.json()).toMatchObject({ state: "sealed", kind: "file", size: encryptor.ciphertextBytes } satisfies Partial<StatusResponse>);

    await openFile(keys);
    expect((await status()).json()).toEqual({ state: "gone", reason: "opened" });
  });

  it("assemble plusieurs morceaux envoyés dans le désordre", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const size = PART_BYTES + 2 * ENCRYPTED_RECORD_BYTES;
    const data = opaque(size);
    expect((await startFile(keys, size)).response.status).toBe(201);
    expect((await putPart(keys.id, 2, data.subarray(PART_BYTES))).response.status).toBe(204);
    expect((await putPart(keys.id, 1, data.subarray(0, PART_BYTES))).response.status).toBe(204);
    expect((await call(`/api/new/file/${keys.id}/complete`, { method: "POST" })).response.status).toBe(201);

    const transfer = await download(keys.id, await openFile(keys));
    expect(transfer.body.byteLength).toBe(size);
    expect(transfer.body).toEqual(data);
  });

  it("refuse un morceau de mauvaise taille, hors limites, et une fin prématurée", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const size = PART_BYTES + ENCRYPTED_RECORD_BYTES;
    expect((await startFile(keys, size)).response.status).toBe(201);
    expect((await putPart(keys.id, 1, opaque(PART_BYTES - 1))).response.status).toBe(400);
    expect((await putPart(keys.id, 3, opaque(ENCRYPTED_RECORD_BYTES))).response.status).toBe(400);
    expect((await putPart(keys.id, 2, opaque(ENCRYPTED_RECORD_BYTES))).response.status).toBe(204);
    expect((await call(`/api/new/file/${keys.id}/complete`, { method: "POST" })).response.status).toBe(409);
    // Le secret n'est pas encore ouvrable.
    expect((await openSecret(keys.id, keys.token)).response.status).toBe(404);
  });

  it("laisse repartir un morceau après une coupure, pas sans fin", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const size = PART_BYTES + ENCRYPTED_RECORD_BYTES;
    const last = opaque(ENCRYPTED_RECORD_BYTES);
    expect((await startFile(keys, size)).response.status).toBe(201);
    // Le compte porte sur le fichier : un morceau peut prendre les essais des autres.
    for (let sent = 0; sent < 2 * projectConfig.limits.sendsPerPart; sent++) {
      expect((await putPart(keys.id, 2, last)).response.status).toBe(204);
    }
    expect((await putPart(keys.id, 1, opaque(PART_BYTES))).response.status).toBe(404);
    // L'envoi est abandonné : plus rien à finir, ni à ouvrir.
    expect(await storedState(keys.id)).toBe("gone");
    expect((await call(`/api/new/file/${keys.id}/complete`, { method: "POST" })).response.status).toBe(404);
    expect((await openSecret(keys.id, keys.token)).json()).toEqual({ error: "gone" });
  });

  it("refuse une taille invalide ou trop grande et un nombre de morceaux faux", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    expect((await startFile(keys, ENCRYPTED_RECORD_BYTES + 1)).response.status).toBe(400);
    expect((await startFile(keys, ENCRYPTED_RECORD_BYTES * 10, 2)).response.status).toBe(400);
    expect((await startFile(keys, ENCRYPTED_RECORD_BYTES * 1_000_000)).response.status).toBe(413);
  });

  it("refuse un faux jeton de téléchargement sans gâcher le vrai", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    expect((await startFile(keys, ENCRYPTED_RECORD_BYTES)).response.status).toBe(201);
    await putPart(keys.id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    await call(`/api/new/file/${keys.id}/complete`, { method: "POST" });
    const token = await openFile(keys);
    expect((await download(keys.id, randomToken())).response.status).toBe(404);
    expect((await call(`/api/download/${keys.id}`)).response.status).toBe(404);
    expect((await download(keys.id, token)).response.status).toBe(200);
  });

  it("abandonne un envoi resté inachevé à l'échéance", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    expect((await startFile(keys, 2 * ENCRYPTED_RECORD_BYTES)).response.status).toBe(201);
    await expireNow(keys.id);
    expect(await runDurableObjectAlarm(stubFor(keys.id))).toBe(true);
    expect(await storedState(keys.id)).toBe("gone");
    expect((await putPart(keys.id, 1, opaque(2 * ENCRYPTED_RECORD_BYTES))).response.status).toBe(404);
  });

  it("efface le fichier ouvert mais jamais téléchargé à la fin du délai", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(keys.id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    await call(`/api/new/file/${keys.id}/complete`, { method: "POST" });
    const token = await openFile(keys);
    await expireNow(keys.id);
    expect(await runDurableObjectAlarm(stubFor(keys.id))).toBe(true);
    expect(await env.BLOBS.head(key(keys.id))).toBeNull();
    const late = await download(keys.id, token);
    expect(late.response.status).toBe(404);
    // Ouvert, puis laissé : c'est bien « ouvert », pas « expiré sans être lu ».
    expect(late.json()).toEqual({ error: "gone", reason: "opened" });
    expect((await openSecret(keys.id, keys.token)).json()).toEqual({ error: "gone", reason: "opened" });
  });
});
