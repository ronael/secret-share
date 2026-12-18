/**
 * Point d'entrée du Worker : pages, création (réservée par Cloudflare Access),
 * ouverture et téléchargement. Le Worker ne voit passer que des données
 * chiffrées ; les clés restent dans le navigateur.
 */
import { projectConfig } from "../project/config/index";
import { fromBase64Url } from "../shared/base64url";
import {
  FILE_CIPHERTEXT_MAX_BYTES,
  isValidFileCiphertextSize,
  isValidTextCiphertextSize,
  partCountFor,
} from "../shared/layout";
import { isSecretId, isToken, type CreatedResponse, type GoneReason, type OpenResponse, type StatusResponse } from "../shared/protocol";
import { AccessKeyCache, verifyAccessJwt } from "./access";
import { errorResponse, HttpError, isSameOrigin, jsonResponse, readJson, secured, withHeaders } from "./http";
import type { SecretBox } from "./secret-box";

export { SecretBox } from "./secret-box";

/** Variable locale seulement (.dev.vars), jamais dans wrangler.jsonc. */
type WorkerEnv = Env & { DEV_SKIP_ACCESS?: string };

const accessKeys = new AccessKeyCache();
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const PART_PATH = /^\/api\/new\/file\/([A-Za-z0-9_-]{22})\/parts\/([1-9][0-9]{0,4})$/;
const COMPLETE_PATH = /^\/api\/new\/file\/([A-Za-z0-9_-]{22})\/complete$/;
const STATUS_PATH = /^\/api\/status\/([A-Za-z0-9_-]{22})$/;
const OPEN_PATH = /^\/api\/open\/([A-Za-z0-9_-]{22})$/;
const DOWNLOAD_PATH = /^\/api\/download\/([A-Za-z0-9_-]{22})$/;

/**
 * Espace des Durable Objects. En production, ils restent dans l'Union européenne ;
 * le runtime local ne gère pas les juridictions, d'où « none » en développement et en test.
 * Toute autre valeur bloque le service plutôt que de changer de lieu sans le dire.
 */
export function secretBoxes(env: Env): DurableObjectNamespace<SecretBox> {
  const jurisdiction: string = env.DO_JURISDICTION;
  if (jurisdiction === "eu") return env.SECRET_BOX.jurisdiction("eu");
  if (jurisdiction === "none") return env.SECRET_BOX;
  throw new Error("DO_JURISDICTION doit valoir « eu » ou « none »");
}

function box(env: Env, id: string): DurableObjectStub<SecretBox> {
  const namespace = secretBoxes(env);
  return namespace.get(namespace.idFromName(id));
}

/** Création réservée : jeton Access valide, sauf en développement local explicite. */
async function isCreator(request: Request, url: URL, env: WorkerEnv): Promise<boolean> {
  if (env.DEV_SKIP_ACCESS === "1" && LOCAL_HOSTS.has(url.hostname)) return true;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (token === null) return false;
  const identity = await verifyAccessJwt(
    token,
    { teamDomain: env.ACCESS_TEAM_DOMAIN, audience: env.ACCESS_AUD },
    accessKeys,
  );
  return identity !== null;
}

function isTtl(value: unknown): value is number {
  return (projectConfig.ttl.optionsSeconds as readonly number[]).includes(value as number);
}

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** La page unique de l'application, jamais gardée en cache. */
async function serveApp(url: URL, env: Env): Promise<Response> {
  return withHeaders(await env.ASSETS.fetch(new URL("/", url)), { "Cache-Control": "no-store, no-transform" });
}

async function newText(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const id = field(body, "id");
  const tokenHash = field(body, "tokenHash");
  const ttlSeconds = field(body, "ttlSeconds");
  const ciphertext = field(body, "ciphertext");
  if (!isSecretId(id) || !isToken(tokenHash) || !isTtl(ttlSeconds) || typeof ciphertext !== "string") {
    throw new HttpError("invalid-request");
  }
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(ciphertext);
  } catch {
    throw new HttpError("invalid-request");
  }
  if (!isValidTextCiphertextSize(bytes.byteLength)) throw new HttpError("invalid-request");
  const result = await box(env, id).createText({ id, tokenHash, ttlSeconds, ciphertext: bytes });
  if (result.status === "conflict") throw new HttpError("conflict");
  return jsonResponse({ expiresAt: result.expiresAt ?? 0 } satisfies CreatedResponse, 201);
}

async function newFile(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const id = field(body, "id");
  const tokenHash = field(body, "tokenHash");
  const ttlSeconds = field(body, "ttlSeconds");
  const size = field(body, "size");
  const partCount = field(body, "partCount");
  if (!isSecretId(id) || !isToken(tokenHash) || !isTtl(ttlSeconds)) throw new HttpError("invalid-request");
  if (typeof size === "number" && size > FILE_CIPHERTEXT_MAX_BYTES) throw new HttpError("too-large");
  if (typeof size !== "number" || !isValidFileCiphertextSize(size)) throw new HttpError("invalid-request");
  if (partCount !== partCountFor(size)) throw new HttpError("invalid-request");
  const result = await box(env, id).createFile({ id, tokenHash, ttlSeconds, size, partCount });
  if (result.status === "conflict") throw new HttpError("conflict");
  return new Response(null, { status: 201 });
}

async function uploadPart(request: Request, env: Env, id: string, partNumber: number): Promise<Response> {
  const length = Number(request.headers.get("Content-Length") ?? "NaN");
  if (!Number.isSafeInteger(length) || request.body === null) throw new HttpError("invalid-request");
  const stub = box(env, id);
  const begin = await stub.beginPart(partNumber);
  if (begin.status === "gone") throw new HttpError("gone");
  if (begin.status === "invalid" || length !== begin.expectedBytes) throw new HttpError("invalid-request");
  // La longueur est connue (Content-Length) : R2 reçoit le flux tel quel, sans copie en mémoire.
  const part = await env.BLOBS.resumeMultipartUpload(begin.key, begin.uploadId).uploadPart(partNumber, request.body);
  const recorded = await stub.recordPart(partNumber, part.etag);
  if (recorded.status === "gone") throw new HttpError("gone");
  return new Response(null, { status: 204 });
}

async function completeFile(env: Env, id: string): Promise<Response> {
  const result = await box(env, id).completeFile();
  if (result.status === "gone") throw new HttpError("gone");
  if (result.status === "incomplete") throw new HttpError("conflict");
  if (result.status === "invalid") throw new HttpError("invalid-request");
  return jsonResponse({ expiresAt: result.expiresAt } satisfies CreatedResponse, 201);
}

/** « gone », avec sa raison quand on la connaît : le destinataire saura s'il doit s'inquiéter. */
function goneError(reason: GoneReason | null): HttpError {
  return new HttpError("gone", reason === null ? {} : { reason });
}

async function secretStatus(env: Env, id: string): Promise<Response> {
  const result = await box(env, id).status();
  if (result.status === "gone") {
    return jsonResponse((result.reason === null ? { state: "gone" } : { state: "gone", reason: result.reason }) satisfies StatusResponse);
  }
  return jsonResponse({ state: "sealed", kind: result.kind, expiresAt: result.expiresAt, size: result.size } satisfies StatusResponse);
}

async function openSecret(request: Request, env: Env, id: string): Promise<Response> {
  const token = field(await readJson(request), "token");
  if (!isToken(token)) throw new HttpError("invalid-request");
  const result = await box(env, id).open(token);
  switch (result.status) {
    case "gone":
      throw goneError(result.reason);
    case "bad-token":
      return errorResponse("bad-token", { attemptsLeft: result.attemptsLeft });
    case "text":
      return jsonResponse({ kind: "text", ciphertext: result.ciphertext } satisfies OpenResponse);
    case "file":
      return jsonResponse({
        kind: "file",
        size: result.size,
        downloadToken: result.downloadToken,
      } satisfies OpenResponse);
  }
}

async function download(request: Request, env: Env, ctx: ExecutionContext, id: string): Promise<Response> {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (token === undefined) throw new HttpError("gone");
  const stub = box(env, id);
  const authorized = await stub.authorizeDownload(token);
  if (authorized.status === "gone") throw goneError(authorized.reason);
  const object = await env.BLOBS.get(authorized.key);
  if (object === null) {
    ctx.waitUntil(stub.finishDownload(token));
    throw new HttpError("gone");
  }
  // Le fichier est effacé dès qu'il a été transmis en entier ; sinon à l'échéance du jeton.
  const { readable, writable } = new FixedLengthStream(object.size);
  ctx.waitUntil(
    object.body
      .pipeTo(writable)
      .then(() => stub.finishDownload(token))
      .catch(() => undefined),
  );
  return new Response(readable, { headers: { "Content-Type": "application/octet-stream" } });
}

async function route(request: Request, url: URL, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = url;
  const method = request.method;

  if (pathname.startsWith("/api/")) {
    if (method !== "GET" && !isSameOrigin(request, url)) throw new HttpError("forbidden");

    if (pathname.startsWith("/api/new/")) {
      if (!(await isCreator(request, url, env))) throw new HttpError("unauthorized");
      if (pathname === "/api/new/text" && method === "POST") return newText(request, env);
      if (pathname === "/api/new/file" && method === "POST") return newFile(request, env);
      const part = PART_PATH.exec(pathname);
      if (part?.[1] !== undefined && part[2] !== undefined && method === "PUT") {
        return uploadPart(request, env, part[1], Number(part[2]));
      }
      const complete = COMPLETE_PATH.exec(pathname);
      if (complete?.[1] !== undefined && method === "POST") return completeFile(env, complete[1]);
      throw new HttpError("not-found");
    }

    const status = STATUS_PATH.exec(pathname);
    if (status?.[1] !== undefined && method === "GET") return secretStatus(env, status[1]);
    const open = OPEN_PATH.exec(pathname);
    if (open?.[1] !== undefined && method === "POST") return openSecret(request, env, open[1]);
    const file = DOWNLOAD_PATH.exec(pathname);
    if (file?.[1] !== undefined && method === "GET") return download(request, env, ctx, file[1]);
    throw new HttpError("not-found");
  }

  if (method !== "GET" && method !== "HEAD") throw new HttpError("not-found");
  if (pathname === projectConfig.paths.open) return serveApp(url, env);
  if (pathname === projectConfig.paths.create) {
    if (!(await isCreator(request, url, env))) throw new HttpError("unauthorized");
    return serveApp(url, env);
  }
  // Fichiers statiques : revalidés à chaque visite, pour qu'une mise à jour s'applique tout de suite.
  // « no-transform » demande aussi à Cloudflare de ne rien réécrire dans ce qui est servi.
  const asset = await env.ASSETS.fetch(request);
  return withHeaders(asset, { "Cache-Control": asset.ok ? "no-cache, no-transform" : "no-store" });
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    try {
      return secured(await route(request, url, env, ctx), url);
    } catch (error) {
      if (error instanceof HttpError) return secured(errorResponse(error.code, error.extra), url);
      // En production, seul le type d'erreur est journalisé : un message peut contenir un identifiant.
      const local = env.DEV_SKIP_ACCESS === "1" && LOCAL_HOSTS.has(url.hostname);
      console.error("Erreur inattendue", local ? error : error instanceof Error ? error.name : "inconnue");
      return secured(errorResponse("unavailable"), url);
    }
  },
} satisfies ExportedHandler<WorkerEnv>;
