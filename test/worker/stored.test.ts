/**
 * Un secret attend jusqu'à sept jours : une mise en ligne ne doit ni le perdre, ni le déplacer.
 *
 * Les enregistrements d'un secret, ici, sont ceux que range la version en ligne le 24 décembre 2026
 * (étiquette deploy-20261223-1857), relevés en la faisant tourner. Ils ne se corrigent pas : si l'un d'eux
 * ne s'ouvre plus, ce sont les secrets déjà déposés qui seraient perdus. Une version qui range autrement
 * ajoute sa forme à côté de celles-ci.
 */
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decryptText, deriveSecretKeys, encryptText, newFollowToken, newMasterSecret, ownerToken } from "../../src/crypto";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { newSecretId, type OpenResponse } from "../../src/shared/protocol";
import { call, confirmReceived, contents, createRequest, openSecret, postJson, randomToken, withdraw } from "./support";

const HOUR = 60 * 60 * 1000;
/** Un fichier d'un seul bloc, tout texte et toute réponse à une demande ont ces tailles une fois chiffrés. */
const FILE_BYTES = 65_552;
const TEXT_BYTES = 65_564;
const ANSWER_BYTES = 155;
const SPARE_KEY_BYTES = 60;

const status = async (id: string) => (await call("/api/status", { id, origin: null })).json();
const hashOf = async (token: string) => toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64Url(token))));

/** L'objet d'un secret, à l'adresse que lui a donnée la version en ligne. */
const objectOf = (id: string) => env.SECRET_BOX.get(env.SECRET_BOX.idFromName(id));

/** Range cet enregistrement comme l'a fait la version en ligne, avec son alarme. */
function store(id: string, record: object, key = "record"): Promise<void> {
  return runInDurableObject(objectOf(id), async (_box, { storage }) => {
    storage.kv.put(key, record);
    await storage.setAlarm(Date.now() + HOUR);
  });
}

/** Un texte déposé avant la mise en ligne, que personne n'a encore ouvert. */
async function storedText(text: string, deadline = Date.now() + HOUR) {
  const id = newSecretId();
  const keys = await deriveSecretKeys(newMasterSecret());
  const follow = await newFollowToken();
  const key = `t/${id}`;
  await env.BLOBS.put(key, await encryptText(keys, text));
  const record = { state: "ready", kind: "text", key, tokenHash: keys.tokenHash, followHash: follow.tokenHash, size: TEXT_BYTES, attemptsLeft: 5, deadline };
  await store(id, record);
  return { ...keys, id, key, record, followToken: follow.token };
}

describe("secret déposé avant une mise en ligne", () => {
  it("s'ouvre après elle, et s'efface une fois lu", async () => {
    const secret = await storedText("déposé hier");
    expect(await status(secret.id)).toEqual({ state: "sealed", kind: "text", expiresAt: secret.record.deadline, size: null });
    const page = randomToken();
    const opened = (await openSecret(secret.id, secret.token, page)).json() as OpenResponse;
    if (opened.kind !== "text") throw new Error("texte attendu");
    expect(await decryptText(secret, fromBase64Url(opened.ciphertext))).toBe("déposé hier");
    expect((await confirmReceived(secret.id, page)).json()).toEqual({ erased: true });
    expect(await env.BLOBS.head(secret.key)).toBeNull();
    expect(await status(secret.id)).toEqual({ state: "gone", reason: "opened" });
  });

  it("s'efface à son échéance, ou quand la personne qui l'a envoyé le reprend", async () => {
    const [expired, withdrawn] = [await storedText("jamais lu", Date.now() - 1), await storedText("repris")];
    expect(await runDurableObjectAlarm(objectOf(expired.id))).toBe(true);
    await withdraw(withdrawn.id, withdrawn.followToken);
    for (const [{ id, key }, reason] of [[expired, "expired"], [withdrawn, "withdrawn"]] as const) {
      expect(await status(id)).toEqual({ state: "gone", reason });
      expect(await env.BLOBS.head(key)).toBeNull();
    }
  });

  it("reste à la page qui le recevait à ce moment-là, et dit aux autres ce qu'il est devenu", async () => {
    const secret = await storedText("en cours de lecture");
    const page = randomToken();
    await store(secret.id, { ...secret.record, state: "opened", readerHash: await hashOf(page) });
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "opened" });
    expect((await openSecret(secret.id, randomToken(), page)).json()).toEqual({ error: "bad-token", attemptsLeft: 4 });
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);

    const read = newSecretId();
    await store(read, { state: "gone", cleanup: null, reason: "opened", readerHash: null, deadline: Date.now() + HOUR });
    expect(await status(read)).toEqual({ state: "gone", reason: "opened" });
  });

  it("peut être un fichier, déjà complet ou encore en cours d'envoi", async () => {
    const id = newSecretId();
    const key = `f/${id}`;
    const keys = await deriveSecretKeys(newMasterSecret());
    const bytes = new Uint8Array(FILE_BYTES).fill(7);
    const upload = await env.BLOBS.createMultipartUpload(key);
    const { etag } = await upload.uploadPart(1, bytes);
    const common = { kind: "file", key, tokenHash: keys.tokenHash, followHash: null, size: FILE_BYTES };
    await store(id, { ...common, state: "uploading", ttlSeconds: 3600, partCount: 1, uploadId: upload.uploadId, parts: { "1": etag }, sendsLeft: 9, deadline: Date.now() + HOUR });
    expect((await call("/api/new/file/complete", { id, method: "POST" })).response.status).toBe(201);

    // Le même, déjà complet, tel que l'aurait rangé la version en ligne.
    await store(id, { ...common, state: "ready", attemptsLeft: 5, deadline: Date.now() + HOUR });
    const page = randomToken();
    expect((await openSecret(id, keys.token, page)).json()).toEqual({ kind: "file", size: FILE_BYTES });
    expect((await call("/api/download", { id, headers: { Authorization: `Bearer ${page}` } })).body).toEqual(bytes);
    expect((await confirmReceived(id, page)).json()).toEqual({ erased: true });
    expect(await env.BLOBS.head(key)).toBeNull();
  });
});

describe("demande faite avant une mise en ligne", () => {
  it("reçoit sa réponse après elle, et rend toujours le double de sa clé", async () => {
    // La forme de deploy-20261224-1707, la première version en ligne à en garder.
    const id = newSecretId();
    const [owner, guest, phrase, spareKey] = [randomToken(), randomToken(), randomToken(), "double de la clé, chiffré"];
    const passphrase = { spareKey, tokenHash: await hashOf(phrase), attemptsLeft: 5 };
    const sealed = { ownerHash: await hashOf(owner), answerHash: await hashOf(guest), invitation: "invitation", keyring: "trousseau" };
    await store(id, { ...sealed, state: "waiting", passkey: spareKey, passphrase, deadline: Date.now() + HOUR }, "request");
    expect((await call("/api/request/status", { id, origin: null })).json()).toMatchObject({ state: "waiting", invitation: "invitation", passkey: spareKey, passphrase: true });
    expect((await postJson("/api/request/unlock", { token: phrase }, { id })).json()).toEqual({ state: "unlocked", spareKey });
    const answer = toBase64Url(new Uint8Array(ANSWER_BYTES));
    expect((await postJson("/api/request/answer", { token: guest, answer }, { id })).json()).toEqual({ state: "answered" });
    expect((await postJson("/api/request/collect", { token: owner }, { id })).json()).toMatchObject({ state: "answered", keyring: "trousseau", answer });
  });

  it("reste bloquée pour une phrase épuisée avant elle, et en accepte une autre", async () => {
    // deploy-20261224-1707 n'écrivait qu'un mot, sans l'empreinte de la phrase.
    const [id, owner, phrase] = [newSecretId(), randomToken(), randomToken()];
    const sealed = { ownerHash: await hashOf(owner), answerHash: await hashOf(randomToken()), invitation: "invitation", keyring: "trousseau" };
    await store(id, { ...sealed, state: "waiting", passphrase: "spent", deadline: Date.now() + HOUR }, "request");
    expect((await call("/api/request/status", { id, origin: null })).json()).toMatchObject({ state: "waiting", passphrase: false });
    expect((await postJson("/api/request/unlock", { token: phrase }, { id })).json()).toEqual({ error: "bad-token", attemptsLeft: 0 });
    const spare = { token: owner, kind: "passphrase", spareKey: toBase64Url(new Uint8Array(SPARE_KEY_BYTES)), tokenHash: await hashOf(phrase) };
    expect((await postJson("/api/request/spare-key", spare, { id })).json()).toEqual({ state: "kept" });
    expect((await postJson("/api/request/unlock", { token: phrase }, { id })).json()).toEqual({ state: "unlocked", spareKey: spare.spareKey });
  });

  it("se souvient des essais déjà comptés, même quand une autre phrase passe entre-temps, et d'une phrase qui n'en a plus", async () => {
    const [id, owner] = [newSecretId(), randomToken()];
    const [counted, other] = [await hashOf(randomToken()), await hashOf(randomToken())];
    const sealed = { ownerHash: await hashOf(owner), answerHash: await hashOf(randomToken()), invitation: "invitation", keyring: "trousseau" };
    const waiting = { ...sealed, state: "waiting", deadline: Date.now() + HOUR };
    const spareKey = toBase64Url(new Uint8Array(SPARE_KEY_BYTES));
    const keep = async (tokenHash: string) => (await postJson("/api/request/spare-key", { token: owner, kind: "passphrase", spareKey, tokenHash }, { id })).json();
    await store(id, { ...waiting, passphrase: { spareKey, tokenHash: counted, attemptsLeft: 2 } }, "request");
    for (const phrase of [other, counted]) expect(await keep(phrase)).toEqual({ state: "kept" });
    expect((await postJson("/api/request/unlock", { token: randomToken() }, { id })).json()).toEqual({ error: "bad-token", attemptsLeft: 1 });

    // La forme de la version qui a suivi.
    await store(id, { ...waiting, usesLeft: 40, passphrase: "spent", formerPhrases: { [counted]: 0 } }, "request");
    expect((await call("/api/request/status", { id, origin: null })).json()).toMatchObject({ state: "waiting", passphrase: false });
    expect(await keep(counted)).toEqual({ error: "conflict" });
    expect(await keep(other)).toEqual({ state: "kept" });
  });

  it("reste lisible si la version d'avant revient : elle ne connaît que ces deux formes, et recopie le reste", async () => {
    // scripts/deploy.mjs remet deploy-20261224-1707 en ligne si le site ne passe pas son contrôle.
    const { id, ownerKey } = await createRequest();
    const { token } = await ownerToken(ownerKey);
    const phrase = { spareKey: toBase64Url(new Uint8Array(SPARE_KEY_BYTES)), tokenHash: await hashOf(randomToken()) };
    const stored = async () => (await contents(id)).records;
    await postJson("/api/request/spare-key", { token, kind: "passphrase", ...phrase }, { id });
    expect(await stored()).toMatchObject([["request", { passphrase: { ...phrase, attemptsLeft: 5 } }]]);
    for (let attempt = 0; attempt < 5; attempt++) await postJson("/api/request/unlock", { token: randomToken() }, { id });
    // Tout autre chose que ce mot, elle le prendrait pour une phrase qui ouvre encore.
    expect(await stored()).toMatchObject([["request", { passphrase: "spent" }]]);
  });
});

describe("lieu où vivent les secrets", () => {
  /** Un espace d'objets qui note la juridiction demandée. Le runtime local n'en connaît aucune : les objets rendus sont les siens. */
  const noting = <T extends Rpc.DurableObjectBranded | undefined>(namespace: DurableObjectNamespace<T>, asked: string[]) => ({
    idFromName: (name: string) => namespace.idFromName(name),
    get: (id: DurableObjectId) => namespace.get(id),
    jurisdiction: (place: string) => {
      asked.push(place);
      return namespace;
    },
  });

  it("est l'Union européenne, pour le secret comme pour le compteur du jour, ou nulle part", async () => {
    const payload = { tokenHash: randomToken(), ttlSeconds: 3600, ciphertext: toBase64Url(new Uint8Array(TEXT_BYTES)) };
    const asked: string[] = [];
    const bindings = { DO_JURISDICTION: "eu", SECRET_BOX: noting(env.SECRET_BOX, asked), DAILY_BUDGET: noting(env.DAILY_BUDGET, asked) };
    expect((await postJson("/api/new/text", payload, { bindings })).response.status).toBe(201);
    // Sous un autre lieu, le même nom désigne un autre objet : les secrets qui attendent seraient perdus aussi.
    expect(asked).toEqual(["eu", "eu"]);
    // Un réglage absent ou mal écrit ferme le service, au lieu de changer de lieu sans le dire.
    for (const DO_JURISDICTION of ["", "us"]) expect((await postJson("/api/new/text", payload, { bindings: { DO_JURISDICTION } })).response.status).toBe(503);
  });
});
