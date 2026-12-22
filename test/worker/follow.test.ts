/**
 * L'expéditeur suit son secret, et peut le reprendre tant que personne ne l'a ouvert. Son
 * jeton ne donne rien à lire, et le lien du secret ne permet pas de se faire passer pour lui.
 */
import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { deriveSecretKeys, newFollowToken, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { ENCRYPTED_RECORD_BYTES, TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import type { CreatedResponse, StartedFileResponse, StatusResponse } from "../../src/shared/protocol";
import { breakStorage, call, confirmReceived, createTextSecret, expireNow, openSecret, postJson, randomToken, stubFor, withdraw } from "./support";

const { textPrefix, filePrefix } = projectConfig.storage;
const status = async (id: string) => (await call("/api/status", { id, origin: null })).json() as StatusResponse;

/** Un texte quelconque : le serveur n'en voit que la taille. */
const CIPHERTEXT = toBase64Url(new Uint8Array(TEXT_CIPHERTEXT_BYTES));

describe("secret repris par son expéditeur", () => {
  it("s'efface aussitôt, et dit au destinataire qui arrive ensuite qu'il a été repris", async () => {
    const secret = await createTextSecret("envoyé à la mauvaise personne");
    const answer = await withdraw(secret.id, secret.followToken);
    expect(answer.response.status).toBe(200);
    expect(answer.json()).toEqual({ state: "gone", reason: "withdrawn" });
    expect(await env.BLOBS.head(textPrefix + secret.id)).toBeNull();
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "withdrawn" });
    expect(await status(secret.id)).toEqual({ state: "gone", reason: "withdrawn" });
    // La réponse a pu se perdre : redemander donne la même.
    expect((await withdraw(secret.id, secret.followToken)).json()).toEqual({ state: "gone", reason: "withdrawn" });
  });

  it("ne s'ouvre plus, même si R2 ne répond pas à ce moment-là, et son contenu s'efface ensuite", async () => {
    const secret = await createTextSecret("repris pendant une panne");
    await breakStorage(secret.id, "delete");
    expect((await withdraw(secret.id, secret.followToken)).json()).toEqual({ state: "gone", reason: "withdrawn" });
    // La page de suivi dit donc que le lien ne marche plus, pas que le secret est effacé.
    expect(await env.BLOBS.head(textPrefix + secret.id)).not.toBeNull();
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "withdrawn" });

    await breakStorage(secret.id);
    expect(await runDurableObjectAlarm(stubFor(secret.id))).toBe(true);
    expect(await env.BLOBS.head(textPrefix + secret.id)).toBeNull();
  });

  it("résiste à un jeton faux, au jeton d'ouverture aussi, sans coûter d'essai au destinataire", async () => {
    const secret = await createTextSecret("intact");
    for (const wrong of [secret.token, ...Array.from({ length: projectConfig.limits.openAttempts }, randomToken)]) {
      const { response, json } = await withdraw(secret.id, wrong);
      expect(response.status).toBe(403);
      expect(json()).toEqual({ error: "bad-token" });
    }
    // Il lui reste tous ses essais, moins celui-ci.
    expect((await openSecret(secret.id, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: projectConfig.limits.openAttempts - 1 });
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
  });

  it("n'est plus à reprendre une fois ouvert : la page qui le reçoit n'y perd rien", async () => {
    const secret = await createTextSecret("trop tard");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    expect((await withdraw(secret.id, secret.followToken)).json()).toEqual({ state: "gone", reason: "opened" });
    expect(await env.BLOBS.head(textPrefix + secret.id)).not.toBeNull();
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);
    expect((await confirmReceived(secret.id, page)).json()).toEqual({ erased: true });
  });

  it("est dit expiré, et non repris, quand son échéance est passée", async () => {
    const secret = await createTextSecret("en retard");
    await expireNow(secret.id);
    expect((await withdraw(secret.id, secret.followToken)).json()).toEqual({ state: "gone", reason: "expired" });
  });

  it("peut être un fichier, une fois arrivé en entier", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const follow = await newFollowToken();
    const size = ENCRYPTED_RECORD_BYTES;
    const started = await postJson("/api/new/file", { tokenHash: keys.tokenHash, followHash: follow.tokenHash, ttlSeconds: 3600, size, partCount: 1 });
    const { id } = started.json() as StartedFileResponse;
    await call("/api/new/file/parts/1", { id, method: "PUT", headers: { "Content-Length": String(size) }, body: new Uint8Array(size) });
    // Pendant l'envoi, il n'y a encore rien à reprendre, et l'envoi continue.
    expect((await withdraw(id, follow.token)).json()).toEqual({ state: "gone" });
    expect((await call("/api/new/file/complete", { id, method: "POST" })).response.status).toBe(201);

    expect(await env.BLOBS.head(filePrefix + id)).not.toBeNull();
    expect((await withdraw(id, follow.token)).json()).toEqual({ state: "gone", reason: "withdrawn" });
    expect(await env.BLOBS.head(filePrefix + id)).toBeNull();
  });

  it("se crée aussi sans suivi, depuis une page chargée avant son arrivée ; personne ne peut alors le reprendre", async () => {
    const { tokenHash } = await deriveSecretKeys(newMasterSecret());
    const created = await postJson("/api/new/text", { tokenHash, ttlSeconds: 3600, ciphertext: CIPHERTEXT });
    expect(created.response.status).toBe(201);
    const { id } = created.json() as CreatedResponse;
    expect((await withdraw(id, randomToken())).response.status).toBe(403);
    expect(await status(id)).toMatchObject({ state: "sealed" });
  });

  it("refuse une demande mal formée", async () => {
    const { tokenHash } = await deriveSecretKeys(newMasterSecret());
    for (const followHash of ["court", 1, {}]) {
      expect((await postJson("/api/new/text", { tokenHash, followHash, ttlSeconds: 3600, ciphertext: CIPHERTEXT })).response.status).toBe(400);
    }
    const secret = await createTextSecret("intact");
    for (const body of [{}, { followToken: "court" }, { followToken: 1 }]) {
      expect((await postJson("/api/withdraw", body, { id: secret.id })).response.status).toBe(400);
    }
    expect((await postJson("/api/withdraw", { followToken: secret.followToken })).response.status).toBe(400);
    // Un autre site ne peut pas le faire effacer depuis le navigateur de l'expéditeur.
    expect((await postJson("/api/withdraw", { followToken: secret.followToken }, { id: secret.id, origin: "https://ailleurs.example" })).response.status).toBe(403);
    expect(await status(secret.id)).toMatchObject({ state: "sealed" });
  });
});
