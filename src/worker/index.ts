/**
 * Point d'entrée du Worker : pages, création (ouverte à tous dans une limite
 * par adresse IP, ou réservée par Cloudflare Access, toujours sous le plafond
 * du jour), ouverture et téléchargement. Le Worker ne voit passer que des
 * données chiffrées ; les clés restent dans le navigateur.
 */
import { projectConfig } from "../project/config/index";
import { fromBase64Url } from "../shared/base64url";
import {
  FILE_CIPHERTEXT_MAX_BYTES,
  isValidFileCiphertextSize,
  isValidTextCiphertextSize,
  partCountFor,
} from "../shared/layout";
import {
  type CreatedResponse,
  type GoneReason,
  isToken,
  newSecretId,
  type OpenResponse,
  type ReceivedResponse,
  type StartedFileResponse,
  type StatusResponse,
} from "../shared/protocol";
import { AccessKeyCache, verifyAccessJwt } from "./access";
import type { DailyBudget, DailyLimits } from "./daily-budget";
import { errorResponse, HttpError, isSameOrigin, jsonResponse, readJson, secured, withHeaders } from "./http";
import type { SecretBox } from "./secret-box";

export { DailyBudget } from "./daily-budget";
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
const RECEIVED_PATH = /^\/api\/received\/([A-Za-z0-9_-]{22})$/;

/**
 * Espace des Durable Objects. En production, ils restent dans l'Union européenne ;
 * le runtime local ne gère pas les juridictions, d'où « none » en développement et en test.
 * Toute autre valeur bloque le service plutôt que de changer de lieu sans le dire.
 */
function inJurisdiction<T extends Rpc.DurableObjectBranded | undefined>(env: Env, namespace: DurableObjectNamespace<T>): DurableObjectNamespace<T> {
  const jurisdiction: string = env.DO_JURISDICTION;
  if (jurisdiction === "eu") return namespace.jurisdiction("eu");
  if (jurisdiction === "none") return namespace;
  throw new Error("DO_JURISDICTION doit valoir « eu » ou « none »");
}

export function secretBoxes(env: Env): DurableObjectNamespace<SecretBox> {
  return inJurisdiction(env, env.SECRET_BOX);
}

function box(env: Env, id: string): DurableObjectStub<SecretBox> {
  const namespace = secretBoxes(env);
  return namespace.get(namespace.idFromName(id));
}

/** Le compteur du jour UTC : un Durable Object par date, qui repart de zéro le lendemain. */
export function dailyBudget(env: Env): DurableObjectStub<DailyBudget> {
  const namespace = inJurisdiction(env, env.DAILY_BUDGET);
  return namespace.get(namespace.idFromName(new Date().toISOString().slice(0, 10)));
}

export interface WorkerOptions {
  /** Qui peut créer un secret : voir `projectConfig.creation`. */
  readonly creation: "public" | "private";
  /** Plafond de tout le service, par jour : voir `projectConfig.limits.daily`. */
  readonly daily: DailyLimits;
}

/** Compte la création dans le plafond du jour (`fileBytes` : 0 pour un texte), ou la refuse s'il est atteint. */
async function withinDailyBudget(env: Env, fileBytes: number, limits: DailyLimits): Promise<void> {
  if (!(await dailyBudget(env).reserve(fileBytes, limits))) throw new HttpError("daily-limit");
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

/**
 * Création ouverte : quelques secrets par minute et par adresse IP. L'adresse ne
 * sert que de clé au compteur de Cloudflare ; le Worker ne la garde ni ne la journalise.
 */
async function withinCreationLimit(request: Request, env: Env): Promise<void> {
  const address = request.headers.get("CF-Connecting-IP") ?? "local";
  const { success } = await env.CREATION_LIMIT.limit({ key: creationLimitKey(address) });
  if (!success) throw new HttpError("rate-limited");
}

/**
 * La clé du compteur pour une adresse. Un abonné IPv6 reçoit tout un bloc /64 et
 * peut changer d'adresse à chaque requête : en IPv6, c'est le bloc qui compte.
 * Une adresse IPv4, même écrite en IPv6 (::ffff:203.0.113.7), compte telle quelle.
 */
export function creationLimitKey(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head = "", tail] = address.toLowerCase().split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

function isTtl(value: unknown): value is number {
  return (projectConfig.ttl.optionsSeconds as readonly number[]).includes(value as number);
}

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** La page unique de l'application, jamais gardée en cache. */
async function serveApp(url: URL, env: Env, status = 200): Promise<Response> {
  const page = await env.ASSETS.fetch(new URL("/", url));
  return withHeaders(new Response(page.body, { status, headers: page.headers }), { "Cache-Control": "no-store, no-transform" });
}

async function newText(request: Request, env: Env, daily: DailyLimits): Promise<Response> {
  const body = await readJson(request);
  const tokenHash = field(body, "tokenHash");
  const ttlSeconds = field(body, "ttlSeconds");
  const ciphertext = field(body, "ciphertext");
  if (!isToken(tokenHash) || !isTtl(ttlSeconds) || typeof ciphertext !== "string") {
    throw new HttpError("invalid-request");
  }
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(ciphertext);
  } catch {
    throw new HttpError("invalid-request");
  }
  if (!isValidTextCiphertextSize(bytes.byteLength)) throw new HttpError("invalid-request");
  // Un texte compte pour une création, pas dans le volume : de gros fichiers ne bloquent pas les textes.
  await withinDailyBudget(env, 0, daily);
  const id = newSecretId();
  const result = await box(env, id).createText({ id, tokenHash, ttlSeconds, ciphertext: bytes });
  if (result.status === "conflict") throw new HttpError("conflict");
  return jsonResponse({ id, expiresAt: result.expiresAt ?? 0 } satisfies CreatedResponse, 201);
}

async function newFile(request: Request, env: Env, daily: DailyLimits): Promise<Response> {
  const body = await readJson(request);
  const tokenHash = field(body, "tokenHash");
  const ttlSeconds = field(body, "ttlSeconds");
  const size = field(body, "size");
  const partCount = field(body, "partCount");
  if (!isToken(tokenHash) || !isTtl(ttlSeconds)) throw new HttpError("invalid-request");
  if (typeof size === "number" && size > FILE_CIPHERTEXT_MAX_BYTES) throw new HttpError("too-large");
  if (typeof size !== "number" || !isValidFileCiphertextSize(size)) throw new HttpError("invalid-request");
  if (partCount !== partCountFor(size)) throw new HttpError("invalid-request");
  await withinDailyBudget(env, size, daily);
  const id = newSecretId();
  const result = await box(env, id).createFile({ id, tokenHash, ttlSeconds, size, partCount });
  if (result.status === "conflict") throw new HttpError("conflict");
  return jsonResponse({ id } satisfies StartedFileResponse, 201);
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
  if (result.status === "busy") throw new HttpError("unavailable");
  if (result.status === "invalid") throw new HttpError("invalid-request");
  return jsonResponse({ id, expiresAt: result.expiresAt } satisfies CreatedResponse, 201);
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
  const body = await readJson(request);
  const token = field(body, "token");
  const readerToken = field(body, "readerToken");
  if (!isToken(token) || !isToken(readerToken)) throw new HttpError("invalid-request");
  const result = await box(env, id).open(token, readerToken);
  switch (result.status) {
    case "gone":
      throw goneError(result.reason);
    case "bad-token":
      return errorResponse("bad-token", { attemptsLeft: result.attemptsLeft });
    case "text":
      return jsonResponse({ kind: "text", ciphertext: result.ciphertext } satisfies OpenResponse);
    case "file":
      return jsonResponse({ kind: "file", size: result.size } satisfies OpenResponse);
  }
}

async function download(request: Request, env: Env, id: string): Promise<Response> {
  const readerToken = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!isToken(readerToken)) throw new HttpError("gone");
  const authorized = await box(env, id).authorizeDownload(readerToken);
  if (authorized.status === "gone") throw goneError(authorized.reason);
  const object = await env.BLOBS.get(authorized.key);
  // Autorisé, puis introuvable : l'échéance est passée entre les deux.
  if (object === null) throw goneError("unreceived");
  return new Response(object.body, { headers: { "Content-Type": "application/octet-stream" } });
}

async function secretReceived(request: Request, env: Env, id: string): Promise<Response> {
  const readerToken = field(await readJson(request), "readerToken");
  if (!isToken(readerToken)) throw new HttpError("invalid-request");
  return jsonResponse({ erased: await box(env, id).received(readerToken) } satisfies ReceivedResponse);
}

async function route(request: Request, url: URL, env: WorkerEnv, options: WorkerOptions): Promise<Response> {
  const { pathname } = url;
  const method = request.method;

  if (pathname.startsWith("/api/")) {
    if (method !== "GET" && !isSameOrigin(request, url)) throw new HttpError("forbidden");

    if (pathname.startsWith("/api/new/")) {
      const starts = method === "POST" && (pathname === "/api/new/text" || pathname === "/api/new/file");
      if (options.creation === "private") {
        if (!(await isCreator(request, url, env))) throw new HttpError("unauthorized");
      } else if (starts) {
        // Seul le début d'une création compte : les morceaux d'un fichier suivent sans limite.
        await withinCreationLimit(request, env);
      }
      if (pathname === "/api/new/text" && method === "POST") return newText(request, env, options.daily);
      if (pathname === "/api/new/file" && method === "POST") return newFile(request, env, options.daily);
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
    if (file?.[1] !== undefined && method === "GET") return download(request, env, file[1]);
    const received = RECEIVED_PATH.exec(pathname);
    if (received?.[1] !== undefined && method === "POST") return secretReceived(request, env, received[1]);
    throw new HttpError("not-found");
  }

  if (method !== "GET" && method !== "HEAD") throw new HttpError("not-found");
  if (pathname === projectConfig.paths.open) return serveApp(url, env);
  if (pathname === projectConfig.paths.create) {
    // Création ouverte : elle se fait sur la page d'accueil.
    if (options.creation === "public") return Response.redirect(new URL(projectConfig.paths.open, url).toString(), 302);
    if (!(await isCreator(request, url, env))) throw new HttpError("unauthorized");
    return serveApp(url, env);
  }
  // Fichiers statiques : revalidés à chaque visite, pour qu'une mise à jour s'applique tout de suite.
  // « no-transform » demande aussi à Cloudflare de ne rien réécrire dans ce qui est servi.
  const asset = await env.ASSETS.fetch(request);
  // Adresse inconnue, ou lien abîmé en route : la page l'explique. Une réponse vide, un iPhone
  // proposerait de la télécharger.
  if (asset.status === 404) return serveApp(url, env, 404);
  const found = asset.ok || asset.status === 304;
  return withHeaders(asset, { "Cache-Control": found ? "no-cache, no-transform" : "no-store" });
}

/**
 * En clair, la page et ses scripts pourraient être modifiés en route, et le
 * chiffrement avec : rien n'est servi ni accepté en HTTP, sauf en local.
 */
function inHttps(url: URL): Response {
  const target = new URL(url);
  target.protocol = "https:";
  target.port = "";
  return Response.redirect(target.toString(), 301);
}

/** Le Worker, pour un mode de création donné ; les tests essaient les deux. */
export function createWorker(options: WorkerOptions) {
  return {
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const url = new URL(request.url);
      if (url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)) return secured(inHttps(url), url);
      try {
        return secured(await route(request, url, env, options), url);
      } catch (error) {
        if (error instanceof HttpError) return secured(errorResponse(error.code, error.extra), url);
        // En production, seul le type d'erreur est journalisé : un message peut contenir un identifiant.
        const local = env.DEV_SKIP_ACCESS === "1" && LOCAL_HOSTS.has(url.hostname);
        console.error("Erreur inattendue", local ? error : error instanceof Error ? error.name : "inconnue");
        return secured(errorResponse("unavailable"), url);
      }
    },
  } satisfies ExportedHandler<WorkerEnv>;
}

export default createWorker({ creation: projectConfig.creation, daily: projectConfig.limits.daily });
