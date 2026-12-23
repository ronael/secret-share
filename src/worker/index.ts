/**
 * Point d'entrée du Worker : pages, création (ouverte à tous dans une limite
 * par adresse IP, ou réservée par Cloudflare Access, toujours sous le plafond
 * du jour), ouverture, téléchargement et suivi. Le Worker ne voit passer que des
 * données chiffrées ; les clés restent dans le navigateur.
 */
import { projectConfig, publicPages } from "../project/config/index";
import type { FailedAction } from "../shared/daily-totals";
import {
  FILE_CIPHERTEXT_MAX_BYTES,
  isValidFileCiphertextSize,
  isValidTextCiphertextSize,
  partCountFor,
} from "../shared/layout";
import {
  apiPaths,
  type CreatedResponse,
  type GoneReason,
  isToken,
  newSecretId,
  type OpenResponse,
  type ReceivedResponse,
  type StartedFileResponse,
  type StatusResponse,
} from "../shared/protocol";
import { assetCacheControl, PAGE_CACHE_CONTROL } from "../shared/security-headers";
import { AccessKeyCache, verifyAccessJwt } from "./access";
import type { DailyLimits } from "./daily-budget";
import {
  binaryField,
  errorResponse,
  field,
  HttpError,
  inHttps,
  isLocal,
  isSameOrigin,
  jsonResponse,
  readJson,
  secured,
  targetId,
  tokenField,
  withHeaders,
} from "./http";
import { box, dailyBudget } from "./objects";
import { answerRequest, cancelRequest, collectAnswer, createRequest, keepSpareKey, readNewRequest, requestStatus, unlockRequest } from "./request-routes";

export { DailyBudget } from "./daily-budget";
export { Operations } from "./operations";
export { SecretBox } from "./secret-box";

/** Variable locale seulement (.dev.vars), jamais dans wrangler.jsonc. */
type WorkerEnv = Env & { DEV_SKIP_ACCESS?: string };

const accessKeys = new AccessKeyCache();

/** `apiPaths.filePart`, avec le numéro du morceau. */
const PART_PATH = /^\/api\/new\/file\/parts\/([1-9]\d{0,4})$/;

/**
 * Ce que dit le runtime quand un envoi s'arrête en route : un téléphone qui perd le réseau, un
 * onglet fermé. L'erreur vient de R2, à qui part le flux, et rien d'autre ne la distingue d'une
 * panne : `request.signal` ne dit pas encore que le visiteur est parti.
 */
const CONNECTION_LOST = "Network connection lost.";

export interface WorkerOptions {
  /** Qui peut créer un secret : voir `projectConfig.creation`. */
  readonly creation: "public" | "private";
  /** Plafond de tout le service, par jour : voir `projectConfig.limits.daily`. */
  readonly daily: DailyLimits;
}

/** Compte le secret dans le plafond du jour (`fileBytes` : 0 pour un texte), ou le refuse si ce plafond est atteint. */
async function withinDailyBudget(env: Env, fileBytes: number, limits: DailyLimits): Promise<void> {
  if (!(await dailyBudget(env).reserve(fileBytes, limits))) throw new HttpError("daily-limit");
}

/** Création réservée : jeton Access valide, sauf en développement local explicite. */
async function isCreator(request: Request, url: URL, env: WorkerEnv): Promise<boolean> {
  if (env.DEV_SKIP_ACCESS === "1" && isLocal(url)) return true;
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
 * Création ouverte : quelques secrets par minute et par ligne internet. L'adresse ne
 * sert que de clé au compteur de Cloudflare ; le Worker ne la garde ni ne la journalise.
 */
async function withinCreationLimit(request: Request, env: Env): Promise<void> {
  const address = request.headers.get("CF-Connecting-IP") ?? "local";
  const { success } = await env.CREATION_LIMIT.limit({ key: creationLimitKey(address) });
  if (!success) throw new HttpError("rate-limited");
}

/**
 * La clé du compteur pour une adresse. Un abonné IPv6 reçoit tout un bloc, un /56 le plus
 * souvent (RIPE-690), soit 256 réseaux /64, et peut changer d'adresse à chaque requête : en
 * IPv6, c'est ce bloc qui compte. Une adresse IPv4, même écrite en IPv6 (::ffff:203.0.113.7),
 * compte telle quelle.
 */
export function creationLimitKey(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head = "", tail] = address.toLowerCase().split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  // 56 bits : trois groupes, et les deux premiers chiffres du quatrième.
  const fourth = `${(groups[3] ?? "0").padStart(4, "0").slice(0, 2)}00`;
  return `${[...groups.slice(0, 3), fourth].map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/56`;
}

function isTtl(value: unknown): value is number {
  return (projectConfig.ttl.optionsSeconds as readonly number[]).includes(value as number);
}

/** Les adresses des pages publiques, qui ont chacune leur fichier. */
const PAGE_PATHS: ReadonlySet<string> = new Set(publicPages().map(({ path }) => path));
/** Le fichier que Cloudflare sert aux adresses inconnues (scripts/build.mjs) : sous son propre nom, il en est une aussi. */
const UNKNOWN_PAGE = /^\/404(?:\.html)?$/;

/** Une page du site, jamais gardée en cache : celle de `path`, l'accueil par défaut. Le script y choisit l'écran d'après l'adresse. */
async function serveApp(url: URL, env: Env, status = 200, path: string = projectConfig.paths.open): Promise<Response> {
  const page = await env.ASSETS.fetch(new URL(path, url));
  return withHeaders(new Response(page.body, { status, headers: page.headers }), { "Cache-Control": PAGE_CACHE_CONTROL });
}

/** Ce que toute création annonce, vérifié. Sans empreinte de suivi, le secret se crée quand même. */
function announced(body: unknown): { tokenHash: string; followHash: string | null; ttlSeconds: number } {
  const followHash = (field(body, "followHash") ?? null) === null ? null : tokenField(body, "followHash");
  const ttlSeconds = field(body, "ttlSeconds");
  if (!isTtl(ttlSeconds)) throw new HttpError("invalid-request");
  return { tokenHash: tokenField(body, "tokenHash"), followHash, ttlSeconds };
}

async function newText(request: Request, env: Env, daily: DailyLimits): Promise<Response> {
  const body = await readJson(request);
  const common = announced(body);
  const ciphertext = binaryField(body, "ciphertext");
  if (!isValidTextCiphertextSize(ciphertext.byteLength)) throw new HttpError("invalid-request");
  // Un texte compte pour une création, pas dans le volume : de gros fichiers ne bloquent pas les textes.
  await withinDailyBudget(env, 0, daily);
  const id = newSecretId();
  const result = await box(env, id).createText({ id, ...common, ciphertext });
  if (result.status === "conflict") throw new HttpError("conflict");
  return jsonResponse({ id, expiresAt: result.expiresAt ?? 0 } satisfies CreatedResponse, 201);
}

async function newFile(request: Request, env: Env, daily: DailyLimits): Promise<Response> {
  const body = await readJson(request);
  const common = announced(body);
  const size = field(body, "size");
  const partCount = field(body, "partCount");
  if (typeof size === "number" && size > FILE_CIPHERTEXT_MAX_BYTES) throw new HttpError("too-large");
  if (typeof size !== "number" || !isValidFileCiphertextSize(size)) throw new HttpError("invalid-request");
  if (partCount !== partCountFor(size)) throw new HttpError("invalid-request");
  await withinDailyBudget(env, size, daily);
  const id = newSecretId();
  const result = await box(env, id).createFile({ id, ...common, size, partCount });
  if (result.status === "conflict") throw new HttpError("conflict");
  return jsonResponse({ id } satisfies StartedFileResponse, 201);
}

async function uploadPart(request: Request, env: Env, id: string, partNumber: number, daily: DailyLimits): Promise<Response> {
  const length = Number(request.headers.get("Content-Length") ?? "NaN");
  if (!Number.isSafeInteger(length) || request.body === null) throw new HttpError("invalid-request");
  const stub = box(env, id);
  const begin = await stub.beginPart(partNumber, length, daily);
  if (begin.status === "invalid") throw new HttpError("invalid-request");
  if (begin.status !== "ok") throw new HttpError(begin.status);
  // La longueur est connue (Content-Length) : R2 reçoit le flux tel quel, sans copie en mémoire.
  const part = await env.BLOBS.resumeMultipartUpload(begin.key, begin.uploadId)
    .uploadPart(partNumber, request.body)
    .catch((error: unknown) => {
      throw error instanceof Error && error.message === CONNECTION_LOST ? new HttpError("unavailable") : error;
    });
  const recorded = await stub.recordPart(partNumber, part.etag);
  if (recorded.status === "gone") throw new HttpError("gone");
  return new Response(null, { status: 204 });
}

async function completeFile(env: Env, id: string): Promise<Response> {
  const result = await box(env, id).completeFile();
  if (result.status === "gone") throw new HttpError("gone");
  if (result.status === "incomplete") throw new HttpError("conflict");
  // R2 a manqué l'assemblage : une panne, qui se compte. Sinon, la première demande va répondre.
  if (result.status === "busy") throw result.missed ? new Error("fichier non assemblé") : new HttpError("unavailable");
  if (result.status === "invalid") throw new HttpError("invalid-request");
  return jsonResponse({ id, expiresAt: result.expiresAt } satisfies CreatedResponse, 201);
}

/** « gone », avec sa raison quand on la connaît : le destinataire saura s'il doit s'inquiéter. */
function goneError(reason: GoneReason | null): HttpError {
  return new HttpError("gone", reason === null ? {} : { reason });
}

/** Un secret qui n'est plus là, dit comme un état et non comme une erreur. */
function goneState(reason: GoneReason | null): Response {
  return jsonResponse((reason === null ? { state: "gone" } : { state: "gone", reason }) satisfies StatusResponse);
}

async function secretStatus(env: Env, id: string): Promise<Response> {
  const result = await box(env, id).status();
  if (result.status === "gone") return goneState(result.reason);
  return jsonResponse({ state: "sealed", kind: result.kind, expiresAt: result.expiresAt, size: result.size } satisfies StatusResponse);
}

async function openSecret(request: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson(request);
  const result = await box(env, id).open(tokenField(body, "token"), tokenField(body, "readerToken"));
  switch (result.status) {
    case "gone":
      throw goneError(result.reason);
    case "bad-token":
      return errorResponse("bad-token", result.attemptsLeft === null ? {} : { attemptsLeft: result.attemptsLeft });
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
  const readerToken = tokenField(await readJson(request), "readerToken");
  return jsonResponse({ erased: await box(env, id).received(readerToken) } satisfies ReceivedResponse);
}

async function withdrawSecret(request: Request, env: Env, id: string): Promise<Response> {
  const result = await box(env, id).withdraw(tokenField(await readJson(request), "followToken"));
  return result.status === "bad-token" ? errorResponse("bad-token") : goneState(result.reason);
}

/** Une demande de secret tient sous les mêmes plafonds qu'un secret : elle occupe autant de place, et se répète aussi vite. */
async function newRequest(request: Request, env: Env, daily: DailyLimits): Promise<Response> {
  const input = readNewRequest(await readJson(request));
  if (!(await dailyBudget(env).reserveRequest(daily))) throw new HttpError("daily-limit");
  return createRequest(env, input);
}

/** Ce qui commence une création, et compte dans la limite par adresse. */
const CREATIONS: readonly string[] = [`POST ${apiPaths.newText}`, `POST ${apiPaths.newFile}`, `POST ${apiPaths.newRequest}`];

async function create(request: Request, url: URL, env: WorkerEnv, options: WorkerOptions): Promise<Response> {
  const asked = `${request.method} ${url.pathname}`;
  if (options.creation === "private") {
    if (!(await isCreator(request, url, env))) throw new HttpError("unauthorized");
  } else if (CREATIONS.includes(asked)) {
    // Seul le début d'une création compte : les morceaux d'un fichier suivent sans limite.
    await withinCreationLimit(request, env);
  }
  switch (asked) {
    case `POST ${apiPaths.newText}`:
      return newText(request, env, options.daily);
    case `POST ${apiPaths.newFile}`:
      return newFile(request, env, options.daily);
    case `POST ${apiPaths.newRequest}`:
      return newRequest(request, env, options.daily);
    case `POST ${apiPaths.fileComplete}`:
      return completeFile(env, targetId(request));
  }
  const part = PART_PATH.exec(url.pathname)?.[1];
  if (part === undefined || request.method !== "PUT") throw new HttpError("not-found");
  return uploadPart(request, env, targetId(request), Number(part), options.daily);
}

async function route(request: Request, url: URL, env: WorkerEnv, options: WorkerOptions): Promise<Response> {
  const { pathname } = url;
  const { method } = request;

  if (pathname.startsWith("/api/")) {
    if (method !== "GET" && !isSameOrigin(request, url)) throw new HttpError("forbidden");
    if (pathname.startsWith("/api/new/")) return create(request, url, env, options);
    switch (`${method} ${pathname}`) {
      case `GET ${apiPaths.status}`:
        return secretStatus(env, targetId(request));
      case `POST ${apiPaths.open}`:
        return openSecret(request, env, targetId(request));
      case `GET ${apiPaths.download}`:
        return download(request, env, targetId(request));
      case `POST ${apiPaths.received}`:
        return secretReceived(request, env, targetId(request));
      case `POST ${apiPaths.withdraw}`:
        return withdrawSecret(request, env, targetId(request));
      case `GET ${apiPaths.requestStatus}`:
        return requestStatus(env, targetId(request));
      case `POST ${apiPaths.requestAnswer}`:
        return answerRequest(request, env, targetId(request));
      case `POST ${apiPaths.requestCollect}`:
        return collectAnswer(request, env, targetId(request));
      case `POST ${apiPaths.requestCancel}`:
        return cancelRequest(request, env, targetId(request));
      case `POST ${apiPaths.requestSpareKey}`:
        return keepSpareKey(request, env, targetId(request));
      case `POST ${apiPaths.requestUnlock}`:
        return unlockRequest(request, env, targetId(request));
    }
    throw new HttpError("not-found");
  }

  if (method !== "GET" && method !== "HEAD") throw new HttpError("not-found");
  if (PAGE_PATHS.has(pathname)) return serveApp(url, env, 200, pathname);
  if (pathname === projectConfig.paths.create) {
    // Création ouverte : elle se fait sur la page d'accueil.
    if (options.creation === "public") return Response.redirect(new URL(projectConfig.paths.open, url).toString(), 302);
    if (!(await isCreator(request, url, env))) throw new HttpError("unauthorized");
    return serveApp(url, env);
  }
  // En ligne, Cloudflare sert les pages, les fichiers et les adresses inconnues sans appeler le
  // Worker (wrangler.jsonc), avec les en-têtes de dist/client/_headers : n'arrive ici que 404.html,
  // demandé sous son nom. Le même traitement vaut pour les tests et pour tout autre hébergement.
  const asset = await env.ASSETS.fetch(request);
  // Adresse inconnue, ou lien abîmé en route : la page l'explique. Une réponse vide, un iPhone
  // proposerait de la télécharger.
  if (asset.status === 404 || UNKNOWN_PAGE.test(pathname)) return serveApp(url, env, 404);
  const found = asset.ok || asset.status === 304;
  return withHeaders(asset, { "Cache-Control": found ? assetCacheControl(pathname) : "no-store" });
}

/** Ce que voulait faire le visiteur, d'après la seule adresse de sa requête, qui ne dit jamais quel secret. */
function actionOf(pathname: string): FailedAction {
  // Répondre à une demande de secret, c'est encore en donner un.
  if (pathname.startsWith("/api/new/") || pathname === apiPaths.requestAnswer) return "create";
  if (pathname === apiPaths.open) return "open";
  return pathname === apiPaths.download ? "download" : "other";
}

/**
 * Ajoute une action manquée aux totaux du jour. Le visiteur a déjà sa réponse : personne n'attend
 * ce compteur, et sa panne ne s'ajoute pas à celle qu'il raconte.
 *
 * Un refus ne se compte pas, et surtout pas « rate-limited » : le compteur de Cloudflare répond sans
 * toucher à l'objet du jour, et un robot qui insiste ferait sinon payer chacun de ses refus.
 */
async function countFailure(env: Env, action: FailedAction): Promise<void> {
  try {
    await dailyBudget(env).countFailure(action);
  } catch {
    // Le total du jour sera trop bas d'un ; les journaux de Cloudflare gardent l'erreur.
  }
}

/** Le Worker, pour un mode de création donné ; les tests essaient les deux. */
export function createWorker(options: WorkerOptions) {
  return {
    async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
      const url = new URL(request.url);
      if (url.protocol === "http:" && !isLocal(url)) return secured(inHttps(url), url);
      try {
        return secured(await route(request, url, env, options), url);
      } catch (error) {
        if (error instanceof HttpError) return secured(errorResponse(error.code, error.extra), url);
        const action = actionOf(url.pathname);
        ctx.waitUntil(countFailure(env, action));
        // En production, seul le type d'erreur est journalisé : un message peut contenir un identifiant.
        const local = env.DEV_SKIP_ACCESS === "1" && isLocal(url);
        const kind = error instanceof Error ? error.name : "inconnue";
        console.error(`Erreur inattendue (${action})`, local ? error : kind);
        return secured(errorResponse("unavailable"), url);
      }
    },
  } satisfies ExportedHandler<WorkerEnv>;
}

export default createWorker({ creation: projectConfig.creation, daily: projectConfig.limits.daily });
