import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { deriveSecretKeys, FileDecryptor, FileEncryptor, newMasterSecret, type SecretKeys } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { ENCRYPTED_RECORD_BYTES, FILE_CIPHERTEXT_MAX_BYTES, PART_BYTES, partCountFor } from "../../src/shared/layout";
import { type CreatedResponse, newSecretId, type StartedFileResponse, type StatusResponse } from "../../src/shared/protocol";
import { receiveWindowSeconds } from "../../src/shared/receive-window";
import { RECORD_KEY, type SecretBox } from "../../src/worker/secret-box";
import { afterAnswers } from "./after-answers";
import {
  breakStorage,
  call,
  confirmReceived,
  expireNow,
  inside,
  openSecret,
  postJson,
  randomToken,
  refuseWrites,
  replaceStorage,
  storedRecord,
  storedState,
  stubFor,
} from "./support";

const key = (id: string) => projectConfig.storage.filePrefix + id;

function putPart(id: string, partNumber: number, bytes: Uint8Array) {
  return call(`/api/new/file/parts/${partNumber}`, {
    id,
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.byteLength) },
    body: bytes,
  });
}

function download(id: string, token: string) {
  return call("/api/download", { id, headers: { Authorization: `Bearer ${token}` } });
}

function announceFile(keys: SecretKeys, size: number, partCount = partCountFor(size), extra: object = {}) {
  return postJson("/api/new/file", { tokenHash: keys.tokenHash, ttlSeconds: 3600, size, partCount, ...extra });
}

/** Annonce un fichier, et rend l'identifiant que lui donne le serveur. */
async function startFile(keys: SecretKeys, size: number): Promise<string> {
  const { response, json } = await announceFile(keys, size);
  expect(response.status).toBe(201);
  return (json() as StartedFileResponse).id;
}

function completeFile(id: string) {
  return call("/api/new/file/complete", { id, method: "POST" });
}

/** Données quelconques : le serveur ne voit jamais que des octets chiffrés. */
function opaque(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 65_536) {
    crypto.getRandomValues(bytes.subarray(index, Math.min(index + 65_536, length)));
  }
  return bytes;
}

/** Un fichier d'un seul bloc, déposé en entier : il attend qu'on l'ouvre. */
async function depositFile(keys: SecretKeys): Promise<string> {
  const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
  await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
  expect((await completeFile(id)).response.status).toBe(201);
  return id;
}

/** Une page ouvre le fichier ; rend son jeton, qui autorise le téléchargement. */
async function openFile(id: string, keys: SecretKeys): Promise<string> {
  const readerToken = randomToken();
  const opened = await openSecret(id, keys.token, readerToken);
  expect(opened.response.status).toBe(200);
  expect(opened.json()).toMatchObject({ kind: "file" });
  return readerToken;
}

describe("secret fichier", () => {
  it("laisse à un gros fichier le temps d'arriver sur une connexion lente", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    expect((await completeFile(id)).response.status).toBe(201);
    // Comme s'il faisait 100 Mo : le serveur s'en tient à la taille qu'il a enregistrée.
    await runInDurableObject(stubFor(id), (_instance, { storage }) => {
      storage.kv.put(RECORD_KEY, { ...storage.kv.get<object>(RECORD_KEY), size: FILE_CIPHERTEXT_MAX_BYTES });
    });
    await openFile(id, keys);
    const alarm = await runInDurableObject(stubFor(id), (_instance, { storage }) => storage.getAlarm());
    const window = receiveWindowSeconds(FILE_CIPHERTEXT_MAX_BYTES);
    expect(window).toBeGreaterThan(projectConfig.limits.receiveWindowSeconds);
    expect(Math.round(((alarm ?? 0) - Date.now()) / 1000)).toBe(window);
  });

  it("fait l'aller-retour complet, chiffré de bout en bout, puis disparaît", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const content = new TextEncoder().encode("Relevé de compte — confidentiel\n".repeat(5000));
    const file = new Blob([content], { type: "text/plain" });
    const encryptor = new FileEncryptor(keys, file, { name: "relevé.txt", type: "text/plain", size: file.size });

    const id = await startFile(keys, encryptor.ciphertextBytes);
    for (let part = 1; part <= encryptor.partCount; part++) {
      expect((await putPart(id, part, await encryptor.encryptPart(part))).response.status).toBe(204);
    }
    const completed = await completeFile(id);
    expect(completed.response.status).toBe(201);

    const page = await openFile(id, keys);
    const transfer = await download(id, page);
    expect(transfer.response.status).toBe(200);
    expect(transfer.response.headers.get("Content-Type")).toBe("application/octet-stream");
    // Le navigateur n'en garde pas de copie, qui survivrait à celle du serveur.
    expect(transfer.response.headers.get("Cache-Control")).toBe("no-store");

    const decryptor = new FileDecryptor(keys);
    await decryptor.push(transfer.body);
    const result = await decryptor.finish();
    expect(result.header.name).toBe("relevé.txt");
    expect(new Uint8Array(await result.blob.arrayBuffer())).toEqual(content);

    // Parti en entier ne veut pas dire arrivé : la page peut le redemander, jusqu'à ce qu'elle confirme.
    expect((await download(id, page)).body.byteLength).toBe(encryptor.ciphertextBytes);
    expect((await confirmReceived(id, page)).json()).toEqual({ erased: true });
    expect(await storedState(id)).toBe("gone");
    expect(await env.BLOBS.head(key(id))).toBeNull();
    expect((await download(id, page)).response.status).toBe(404);
    expect((await openSecret(id, keys.token)).response.status).toBe(404);
  });

  it("ne s'ouvre que pour une page, même si plusieurs arrivent au même instant, et elle seule le télécharge", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await depositFile(keys);
    const pages = Array.from({ length: 5 }, randomToken);
    const answers = await inside(id, (box) => Promise.all(pages.map((page) => box.open(keys.token, page))));
    expect(answers.filter(({ status }) => status === "file")).toHaveLength(1);
    for (const refused of answers.filter(({ status }) => status !== "file")) expect(refused).toEqual({ status: "gone", reason: "opened" });
    const downloads = await Promise.all(pages.map((page) => download(id, page)));
    expect(downloads.filter(({ response }) => response.status === 200)).toHaveLength(1);
  });

  it("refuse pareil le bon jeton et un faux quand l'objet ne peut plus rien écrire", async () => {
    // Un texte attend R2 avant de s'ouvrir, un fichier non : text.test.ts dit pourquoi c'est important.
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await depositFile(keys);
    const allowWrites = await refuseWrites(id);
    for (const token of [randomToken(), keys.token]) {
      const refused = await openSecret(id, token);
      expect([refused.response.status, refused.json()]).toEqual([503, { error: "unavailable" }]);
    }
    allowWrites();
    await openFile(id, keys);
  });

  it("répond pareil si le navigateur redemande la fin d'un envoi, puis plus rien une fois ouvert", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    // Deux demandes à la fois : la seconde est priée de revenir, pas refusée pour de bon.
    const both = await Promise.all([completeFile(id), completeFile(id)]);
    expect(both.map(({ response }) => response.status).toSorted()).toEqual([201, 503]);
    const first = both.find(({ response }) => response.status === 201)?.json() as CreatedResponse;
    const again = await completeFile(id);
    expect(again.response.status).toBe(201);
    expect(again.json()).toEqual(first);
    await openFile(id, keys);
    expect((await completeFile(id)).response.status).toBe(404);
  });

  it("ne s'annonce qu'une fois complet, avec sa taille chiffrée, et plus après l'ouverture", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const content = opaque(150_000);
    const file = new Blob([content]);
    const encryptor = new FileEncryptor(keys, file, { name: "plan.bin", type: "", size: file.size });
    const id = await startFile(keys, encryptor.ciphertextBytes);
    const status = () => call("/api/status", { id, origin: null });

    expect((await status()).json()).toEqual({ state: "gone" });
    for (let part = 1; part <= encryptor.partCount; part++) await putPart(id, part, await encryptor.encryptPart(part));
    expect((await completeFile(id)).response.status).toBe(201);

    const ready = await status();
    expect(ready.response.status).toBe(200);
    expect(ready.json()).toMatchObject({ state: "sealed", kind: "file", size: encryptor.ciphertextBytes } satisfies Partial<StatusResponse>);

    await openFile(id, keys);
    expect((await status()).json()).toEqual({ state: "gone", reason: "opened" });
  });

  it("assemble plusieurs morceaux envoyés dans le désordre", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const size = PART_BYTES + 2 * ENCRYPTED_RECORD_BYTES;
    const data = opaque(size);
    const id = await startFile(keys, size);
    expect((await putPart(id, 2, data.subarray(PART_BYTES))).response.status).toBe(204);
    expect((await putPart(id, 1, data.subarray(0, PART_BYTES))).response.status).toBe(204);
    expect((await completeFile(id)).response.status).toBe(201);

    const transfer = await download(id, await openFile(id, keys));
    expect(transfer.body.byteLength).toBe(size);
    expect(transfer.body).toEqual(data);
  });

  it("refuse un morceau de mauvaise taille, hors limites, et une fin prématurée", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const size = PART_BYTES + ENCRYPTED_RECORD_BYTES;
    const id = await startFile(keys, size);
    const started = await storedRecord(id);
    expect((await putPart(id, 1, opaque(PART_BYTES - 1))).response.status).toBe(400);
    expect((await putPart(id, 3, opaque(ENCRYPTED_RECORD_BYTES))).response.status).toBe(400);
    // Un refus n'écrit rien : un octet envoyé sans fin userait sinon les écritures du jour.
    expect(await storedRecord(id)).toEqual(started);
    expect((await putPart(id, 2, opaque(ENCRYPTED_RECORD_BYTES))).response.status).toBe(204);
    expect((await completeFile(id)).response.status).toBe(409);
    // Le secret n'est pas encore ouvrable.
    expect((await openSecret(id, keys.token)).response.status).toBe(404);
  });

  it("laisse repartir un morceau après une coupure, pas sans fin", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const size = PART_BYTES + ENCRYPTED_RECORD_BYTES;
    const last = opaque(ENCRYPTED_RECORD_BYTES);
    const id = await startFile(keys, size);
    // Le compte porte sur le fichier, assemblage compris : un morceau peut prendre les essais des autres.
    for (let sent = 0; sent < 3 * projectConfig.limits.sendsPerPart; sent++) {
      expect((await putPart(id, 2, last)).response.status).toBe(204);
    }
    expect((await putPart(id, 1, opaque(PART_BYTES))).response.status).toBe(404);
    // L'envoi est abandonné : plus rien à finir, ni à ouvrir.
    expect(await storedState(id)).toBe("gone");
    expect((await completeFile(id)).response.status).toBe(404);
    expect((await openSecret(id, keys.token)).json()).toEqual({ error: "gone" });
  });

  it("compte un à un des envois arrivés ensemble : pas un de plus que permis", async () => {
    const id = await startFile(await deriveSecretKeys(newMasterSecret()), ENCRYPTED_RECORD_BYTES);
    // Un morceau et l'assemblage, à cinq envois chacun : dix en tout. Chacun attend le compteur du jour, et les autres arrivent pendant ce temps.
    const send = (box: SecretBox) => box.beginPart(1, ENCRYPTED_RECORD_BYTES, projectConfig.limits.daily);
    const replies = await inside(id, (box) => Promise.all(Array.from({ length: 14 }, () => send(box))));
    expect(replies.filter(({ status }) => status === "ok")).toHaveLength(10);
    expect(replies.filter(({ status }) => status === "gone")).toHaveLength(4);
  });

  it("reprend un assemblage que R2 a manqué, pas sans fin", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const upload = async () => {
      const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
      await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
      await breakStorage(id, "complete");
      return id;
    };

    const id = await upload();
    expect((await completeFile(id)).response.status).toBe(503);
    await breakStorage(id);
    expect((await completeFile(id)).response.status).toBe(201);

    // Le premier envoi du morceau a déjà pris un essai.
    const stuck = await upload();
    for (let asked = 1; asked < 2 * projectConfig.limits.sendsPerPart; asked++) {
      expect((await completeFile(stuck)).response.status).toBe(503);
    }
    expect((await completeFile(stuck)).response.status).toBe(404);
    expect(await storedState(stuck)).toBe("gone");
  });

  it("reconnaît un fichier que R2 a assemblé, même si sa réponse s'est perdue", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const data = opaque(ENCRYPTED_RECORD_BYTES);
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, data);
    await breakStorage(id, "complete-answer");
    expect((await completeFile(id)).response.status).toBe(201);
    expect((await download(id, await openFile(id, keys))).body).toEqual(data);
  });

  it("n'oublie rien dans R2 si l'échéance passe pendant l'assemblage", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    const { BLOBS } = env;
    await replaceStorage(id, {
      head: (name: string) => BLOBS.head(name),
      delete: (name: string) => BLOBS.delete(name),
      resumeMultipartUpload: (name: string, uploadId: string) => ({
        abort: () => Promise.reject(new Error("R2 ne répond pas")),
        async complete(parts: R2UploadedPart[]) {
          // L'alarme efface tout, puis R2 finit quand même, et sa réponse se perd.
          await expireNow(id);
          expect(await runDurableObjectAlarm(stubFor(id))).toBe(true);
          await BLOBS.resumeMultipartUpload(name, uploadId).complete(parts);
          throw new Error("réponse perdue");
        },
      }),
    });
    expect((await completeFile(id)).response.status).toBe(404);
    expect(await storedState(id)).toBe("gone");
    expect(await BLOBS.head(key(id))).toBeNull();
  });

  it("n'oublie pas non plus un fichier signalé pendant l'assemblage, si R2 manque son effacement", async () => {
    const id = await startFile(await deriveSecretKeys(newMasterSecret()), ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    const { BLOBS } = env;
    const seen = { tooEarly: false, reported: false, missed: false };
    await replaceStorage(id, {
      async delete(name: string) {
        if ((await BLOBS.head(name)) !== null) {
          seen.missed = true;
          throw new Error("R2 ne répond pas");
        }
        // Parti avant que le fichier arrive, il n'a rien à effacer. Sa réponse, la dernière, ne doit pas faire oublier le fichier.
        seen.tooEarly = true;
        while (!seen.missed) await scheduler.wait(1);
      },
      resumeMultipartUpload: (name: string, uploadId: string) => ({
        abort: () => Promise.reject(new Error("assemblage en cours")),
        async complete(parts: R2UploadedPart[]) {
          void stubFor(id).neutralize().then(() => (seen.reported = true));
          while (!seen.tooEarly && !seen.reported) await scheduler.wait(1);
          return BLOBS.resumeMultipartUpload(name, uploadId).complete(parts);
        },
      }),
    });
    expect((await completeFile(id)).response.status).toBe(404);
    while (!seen.reported) await scheduler.wait(1);
    expect(await BLOBS.head(key(id))).not.toBeNull();

    await breakStorage(id);
    expect((await call("/api/status", { id, origin: null })).json()).toEqual({ state: "gone", reason: "attempts" });
    await afterAnswers.done();
    expect(await BLOBS.head(key(id))).toBeNull();
  });

  it("ne vide pas un fichier que R2 vient d'assembler quand l'échéance passe au même instant, sans que rien ne puisse s'écrire", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    const data = opaque(ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, data);
    const { BLOBS } = env;
    await replaceStorage(id, {
      delete: (name: string) => BLOBS.delete(name),
      resumeMultipartUpload: (name: string, uploadId: string) => ({
        abort: () => Promise.reject(new Error("déjà assemblé")),
        async complete(parts: R2UploadedPart[]) {
          const object = await BLOBS.resumeMultipartUpload(name, uploadId).complete(parts);
          await expireNow(id);
          const allowWrites = await refuseWrites(id);
          await expect(runDurableObjectAlarm(stubFor(id))).rejects.toThrow("quota épuisé");
          // Le quota revient, à minuit UTC par exemple, avant que l'objet n'ait la réponse de R2.
          allowWrites();
          return object;
        },
      }),
    });
    expect((await completeFile(id)).response.status).toBe(201);
    expect((await download(id, await openFile(id, keys))).body).toEqual(data);
  });

  it("abandonne un envoi que R2 n'ouvre qu'après l'échéance", async () => {
    const id = newSecretId();
    const opened: string[] = [];
    const { BLOBS } = env;
    await replaceStorage(id, {
      delete: (name: string) => BLOBS.delete(name),
      resumeMultipartUpload: (name: string, uploadId: string) => BLOBS.resumeMultipartUpload(name, uploadId),
      async createMultipartUpload(name: string) {
        // L'alarme ne trouve encore rien à effacer.
        await expireNow(id);
        expect(await runDurableObjectAlarm(stubFor(id))).toBe(true);
        const upload = await BLOBS.createMultipartUpload(name);
        opened.push(upload.uploadId);
        return upload;
      },
    });
    const { tokenHash } = await deriveSecretKeys(newMasterSecret());
    expect(await stubFor(id).createFile({ id, tokenHash, followHash: null, ttlSeconds: 3600, size: ENCRYPTED_RECORD_BYTES, partCount: 1 })).toEqual({ status: "conflict" });
    expect(opened).toHaveLength(1);
    await expect(BLOBS.resumeMultipartUpload(key(id), opened[0] ?? "").uploadPart(1, opaque(ENCRYPTED_RECORD_BYTES))).rejects.toThrow("does not exist");
  });

  it("refuse une taille invalide ou trop grande et un nombre de morceaux faux", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    expect((await announceFile(keys, ENCRYPTED_RECORD_BYTES + 1)).response.status).toBe(400);
    expect((await announceFile(keys, ENCRYPTED_RECORD_BYTES * 10, 2)).response.status).toBe(400);
    expect((await announceFile(keys, ENCRYPTED_RECORD_BYTES * 1_000_000)).response.status).toBe(413);
  });

  it("choisit lui-même l'adresse d'un fichier, quoi qu'on lui demande", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const wanted = newSecretId();
    const { response, json } = await announceFile(keys, ENCRYPTED_RECORD_BYTES, 1, { id: wanted });
    expect(response.status).toBe(201);
    expect((json() as StartedFileResponse).id).not.toBe(wanted);
    expect((await putPart(wanted, 1, opaque(ENCRYPTED_RECORD_BYTES))).response.status).toBe(404);
  });

  it("refuse un faux jeton de téléchargement sans gâcher le vrai", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    await completeFile(id);
    // Il attend toujours : rien à télécharger, mais ce n'est pas « expiré ».
    expect((await download(id, randomToken())).json()).toEqual({ error: "gone" });
    const token = await openFile(id, keys);
    expect((await download(id, randomToken())).response.status).toBe(404);
    expect((await call("/api/download", { id })).response.status).toBe(404);
    expect((await download(id, token)).response.status).toBe(200);
  });

  it("abandonne un envoi resté inachevé à l'échéance", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, 2 * ENCRYPTED_RECORD_BYTES);
    const { uploadId = "" } = (await storedRecord(id)) as { uploadId?: string };
    const upload = env.BLOBS.resumeMultipartUpload(key(id), uploadId);
    await upload.uploadPart(1, opaque(2 * ENCRYPTED_RECORD_BYTES));
    await expireNow(id);
    expect(await runDurableObjectAlarm(stubFor(id))).toBe(true);
    expect(await storedState(id)).toBe("gone");
    expect((await putPart(id, 1, opaque(2 * ENCRYPTED_RECORD_BYTES))).response.status).toBe(404);
    // R2 aussi l'a oublié, avec ce qui était déjà arrivé.
    await expect(upload.uploadPart(1, opaque(2 * ENCRYPTED_RECORD_BYTES))).rejects.toThrow("does not exist");
  });

  it("efface le fichier ouvert mais jamais téléchargé à la fin du délai", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await startFile(keys, ENCRYPTED_RECORD_BYTES);
    await putPart(id, 1, opaque(ENCRYPTED_RECORD_BYTES));
    await completeFile(id);
    const page = await openFile(id, keys);
    await expireNow(id);
    expect(await runDurableObjectAlarm(stubFor(id))).toBe(true);
    expect(await env.BLOBS.head(key(id))).toBeNull();
    const late = await download(id, page);
    expect(late.response.status).toBe(404);
    expect(late.json()).toEqual({ error: "gone", reason: "unreceived" });
    // Pour toute autre page, il est « ouvert », pas « expiré sans être lu ».
    expect((await openSecret(id, keys.token)).json()).toEqual({ error: "gone", reason: "opened" });
  });

  it("ne se télécharge plus une fois ce délai passé, même si l'alarme tarde", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const id = await depositFile(keys);
    const page = await openFile(id, keys);
    await expireNow(id);
    const late = await download(id, page);
    expect(late.response.status).toBe(404);
    expect(late.json()).toEqual({ error: "gone", reason: "unreceived" });
    await afterAnswers.done();
    expect(await env.BLOBS.head(key(id))).toBeNull();
  });
});
