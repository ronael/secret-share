import { createExecutionContext, runInDurableObject, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, vi } from "vitest";
import { deriveSecretKeys, encryptText, newFollowToken, newMasterSecret, newRequest, type NewRequest, type SecretKeys } from "../../src/crypto";
import { toBase64Url } from "../../src/shared/base64url";
import { type CreatedResponse, SECRET_ID_HEADER } from "../../src/shared/protocol";
import worker from "../../src/worker/index";
import { box } from "../../src/worker/objects";
import { REQUEST_KEY } from "../../src/worker/request-desk";
import { RECORD_KEY, type SecretBox } from "../../src/worker/secret-box";

type Handler = Pick<typeof worker, "fetch">;

export const LOCAL = "http://localhost";
export const REMOTE = "https://secret.example";
export const JSON_HEADERS = { "Content-Type": "application/json" };

export interface CallInit extends RequestInit {
  /** Adresse de base ; localhost par défaut. */
  base?: string;
  /** En-tête Origin ; celui de la base par défaut, null pour l'omettre. */
  origin?: string | null;
  /** Le Worker appelé : celui de projectConfig par défaut. */
  worker?: Handler;
  /** Le secret visé, que la page désigne par un en-tête. */
  id?: string;
  /** Ce qui remplace, pour cet appel, les services auxquels le Worker est relié : un R2 en panne, par exemple. */
  bindings?: object;
}

/**
 * Adresse IP du visiteur, posée par Cloudflare. Chaque appel en reçoit une au
 * hasard, comme autant de visiteurs : seul le test de la limite en fixe une.
 */
function randomAddress(): string {
  return `10.${[...crypto.getRandomValues(new Uint8Array(3))].join(".")}`;
}

export interface CallResult {
  response: Response;
  body: Uint8Array;
  json: () => unknown;
}

/** Appelle le Worker comme le ferait Cloudflare, et attend ce qu'il finit après avoir répondu. */
export async function call(path: string, init: CallInit = {}): Promise<CallResult> {
  const { base = LOCAL, origin, worker: handler = worker, id, bindings = {}, ...requestInit } = init;
  const headers = new Headers(requestInit.headers);
  if (id !== undefined) headers.set(SECRET_ID_HEADER, id);
  if (origin !== null && !headers.has("Origin")) headers.set("Origin", origin ?? base);
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", randomAddress());
  const request = new Request(base + path, { ...requestInit, headers, redirect: "manual" });
  const context = createExecutionContext();
  const response = await handler.fetch(request, { ...env, ...bindings }, context);
  const body = new Uint8Array(await response.arrayBuffer());
  await waitOnExecutionContext(context);
  return { response, body, json: () => JSON.parse(new TextDecoder().decode(body)) as unknown };
}

export function postJson(path: string, payload: unknown, init: CallInit = {}): Promise<CallResult> {
  return call(path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload), ...init });
}

export function stubFor(id: string): DurableObjectStub<SecretBox> {
  return box(env, id);
}

/** Un secret déposé : ses clés, l'identifiant que le serveur lui a donné, et de quoi le reprendre. */
export type StoredSecret = SecretKeys & { readonly id: string; readonly followToken: string };

/** `headers` : ce que la page ajoute à l'ordinaire, comme un contrôle automatique qui se déclare. */
export async function createTextSecret(text: string, headers: Readonly<Record<string, string>> = {}): Promise<StoredSecret> {
  const keys = await deriveSecretKeys(newMasterSecret());
  const follow = await newFollowToken();
  const ciphertext = toBase64Url(await encryptText(keys, text));
  const payload = { tokenHash: keys.tokenHash, followHash: follow.tokenHash, ttlSeconds: 3600, ciphertext };
  const { response, json } = await postJson("/api/new/text", payload, { headers: { ...JSON_HEADERS, ...headers } });
  expect(response.status).toBe(201);
  return { ...keys, id: (json() as CreatedResponse).id, followToken: follow.token };
}

/** Chaque appel est une autre page, sauf à lui redonner le même `readerToken`. */
export function openSecret(id: string, token: string, readerToken = randomToken()): Promise<CallResult> {
  return postJson("/api/open", { token, readerToken }, { id });
}

/** Cette page dit avoir tout reçu. */
export function confirmReceived(id: string, readerToken: string): Promise<CallResult> {
  return postJson("/api/received", { readerToken }, { id });
}

/** L'expéditeur reprend son secret, avec le jeton de son lien de suivi. */
export function withdraw(id: string, followToken: string): Promise<CallResult> {
  return postJson("/api/withdraw", { followToken }, { id });
}

/** Une page ouvre le secret, le reçoit et le confirme : il n'en reste que la pierre tombale. */
export async function readOnce({ id, token }: StoredSecret): Promise<void> {
  const readerToken = randomToken();
  expect((await openSecret(id, token, readerToken)).response.status).toBe(200);
  expect((await confirmReceived(id, readerToken)).json()).toEqual({ erased: true });
}

/** Une demande de secret enregistrée, et ce que gardent les deux personnes. */
export type StoredRequest = NewRequest & { readonly id: string; readonly expiresAt: number };

export async function createRequest(): Promise<StoredRequest> {
  const request = await newRequest();
  const { response, json } = await postJson("/api/new/request", request.sealed);
  expect(response.status).toBe(201);
  return { ...request, ...(json() as CreatedResponse) };
}

export function randomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Fait comme si l'échéance du secret ou de la demande, ou le terme de sa pierre tombale, était passée (ou tombait à `deadline`). */
export async function expireNow(id: string, deadline = 0): Promise<void> {
  await runInDurableObject(stubFor(id), (_instance, { storage }) => {
    for (const key of [RECORD_KEY, REQUEST_KEY]) {
      const record = storage.kv.get<object>(key);
      if (record !== undefined) storage.kv.put(key, { ...record, deadline });
    }
  });
}

/**
 * L'échéance est passée, et plus aucune alarme ne viendra : Cloudflare rejoue six fois celle qui échoue, en deux
 * minutes et demie, puis y renonce.
 */
export async function expireUnnoticed(id: string): Promise<void> {
  await expireNow(id);
  await runInDurableObject(stubFor(id), (_instance, { storage }) => storage.deleteAlarm());
}

/**
 * Pour ce secret, ces appels à R2 échouent ; aucun, s'il se remet à répondre.
 * « complete-answer » : le fichier est bien assemblé, mais la réponse se perd.
 */
export async function breakStorage(id: string, ...failing: ("get" | "delete" | "complete" | "complete-answer")[]): Promise<void> {
  const { BLOBS } = env;
  const fails = () => Promise.reject(new Error("R2 ne répond pas"));
  const storage = {
    get: failing.includes("get") ? fails : (key: string) => BLOBS.get(key),
    head: (key: string) => BLOBS.head(key),
    delete: failing.includes("delete") ? fails : (key: string) => BLOBS.delete(key),
    resumeMultipartUpload(key: string, uploadId: string) {
      const upload = BLOBS.resumeMultipartUpload(key, uploadId);
      return {
        abort: () => upload.abort(),
        async complete(parts: R2UploadedPart[]) {
          if (failing.includes("complete")) return fails();
          const object = await upload.complete(parts);
          return failing.includes("complete-answer") ? fails() : object;
        },
      };
    },
  };
  await replaceStorage(id, failing.length === 0 ? BLOBS : storage);
}

/** Ce secret, et lui seul, parle à ce R2-là. */
export async function replaceStorage(id: string, storage: object): Promise<void> {
  await runInDurableObject(stubFor(id), (instance) => {
    Object.assign(instance, { env: { ...env, BLOBS: storage } });
  });
}

/**
 * Cet objet lit encore, mais ne peut plus rien écrire, comme ceux qui tournent quand le quota d'écritures du
 * jour s'épuise. Rend de quoi le lui permettre à nouveau.
 */
export async function refuseWrites(id: string): Promise<() => void> {
  const refused = () => {
    throw new Error("quota épuisé");
  };
  const spies = await runInDurableObject(stubFor(id), (_instance, { storage }) => [
    vi.spyOn(storage.kv, "put").mockImplementation(refused),
    vi.spyOn(storage, "setAlarm").mockImplementation(async () => refused()),
    vi.spyOn(storage, "deleteAll").mockImplementation(async () => refused()),
  ]);
  return () => {
    for (const spy of spies) spy.mockRestore();
  };
}

/** Tout ce que garde l'objet d'un secret ou d'une demande : ses enregistrements, et son alarme. */
export function contents(id: string) {
  return runInDurableObject(stubFor(id), async (_instance, { storage }) => ({ records: [...storage.kv.list()], alarm: await storage.getAlarm() }));
}

/** Plusieurs appels dans le même tour de l'objet : le plus serré qu'ils puissent être. */
export function inside<T>(id: string, work: (box: SecretBox) => Promise<T>): Promise<T> {
  return runInDurableObject(stubFor(id), work);
}

/** Les tables et l'alarme d'un objet : ni l'une ni l'autre, s'il ne contient rien. */
export function footprint(stub: DurableObjectStub<Rpc.DurableObjectBranded>) {
  return runInDurableObject(stub, async (_instance, state) => ({
    tables: state.storage.sql.exec<{ name: string }>("SELECT name FROM sqlite_master").toArray().map(({ name }) => name),
    alarm: await state.storage.getAlarm(),
  }));
}

/** L'empreinte d'un objet où rien n'est écrit : Cloudflare l'oublie. */
export const NOTHING = { tables: [], alarm: null };

/** Tout ce que l'objet d'un secret garde de lui ; rien, s'il n'y a pas de secret. */
export function storedRecord(id: string) {
  return runInDurableObject(stubFor(id), (_instance, { storage }) => storage.kv.get<{ state: string }>(RECORD_KEY));
}

export async function storedState(id: string): Promise<string | null> {
  return (await storedRecord(id))?.state ?? null;
}
