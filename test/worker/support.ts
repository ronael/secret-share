import { createExecutionContext, runInDurableObject, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect } from "vitest";
import { deriveSecretKeys, encryptText, newMasterSecret, type SecretKeys } from "../../src/crypto";
import { toBase64Url } from "../../src/shared/base64url";
import worker, { secretBoxes, type SecretBox } from "../../src/worker/index";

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

/** Appelle le Worker comme le ferait Cloudflare, et attend ses tâches de fond. */
export async function call(path: string, init: CallInit = {}): Promise<CallResult> {
  const { base = LOCAL, origin, worker: handler = worker, ...requestInit } = init;
  const headers = new Headers(requestInit.headers);
  if (origin !== null && !headers.has("Origin")) headers.set("Origin", origin ?? base);
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", randomAddress());
  const request = new Request(base + path, { ...requestInit, headers, redirect: "manual" });
  const ctx = createExecutionContext();
  const response = await handler.fetch(request, env, ctx);
  const body = new Uint8Array(await response.arrayBuffer());
  await waitOnExecutionContext(ctx);
  return { response, body, json: () => JSON.parse(new TextDecoder().decode(body)) as unknown };
}

export function postJson(path: string, payload: unknown, init: CallInit = {}): Promise<CallResult> {
  return call(path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload), ...init });
}

export function stubFor(id: string): DurableObjectStub<SecretBox> {
  const namespace = secretBoxes(env);
  return namespace.get(namespace.idFromName(id));
}

export async function createTextSecret(text: string, ttlSeconds = 3600): Promise<SecretKeys> {
  const keys = await deriveSecretKeys(newMasterSecret());
  const ciphertext = toBase64Url(await encryptText(keys, text));
  const { response } = await postJson("/api/new/text", {
    id: keys.id,
    tokenHash: keys.tokenHash,
    ttlSeconds,
    ciphertext,
  });
  expect(response.status).toBe(201);
  return keys;
}

export function openSecret(id: string, token: string): Promise<CallResult> {
  return postJson(`/api/open/${id}`, { token });
}

export function randomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Fait comme si l'échéance du secret était passée. */
export async function expireNow(id: string): Promise<void> {
  await runInDurableObject(stubFor(id), (_instance, state) => {
    state.storage.sql.exec("UPDATE secret SET record = json_set(record, '$.deadline', 0)");
  });
}

export async function storedState(id: string): Promise<string | null> {
  return runInDurableObject(stubFor(id), (_instance, state) => {
    const row = state.storage.sql.exec<{ state: string }>("SELECT json_extract(record, '$.state') AS state FROM secret").toArray()[0];
    return row?.state ?? null;
  });
}
