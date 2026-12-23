import { projectConfig } from "../project/config/index";
import { nextUtcDay } from "../shared/day";
import { fromBase64Url } from "../shared/base64url";
import { type ErrorCode, type ErrorResponse, isSecretId, isToken, SECRET_ID_HEADER } from "../shared/protocol";
import { HTTPS_ONLY_HEADERS, SECURITY_HEADERS } from "../shared/security-headers";

/** Recopie une réponse (ses en-têtes peuvent être figés) en remplaçant certains en-têtes. */
export function withHeaders(response: Response, replaced: Record<string, string>): Response {
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(replaced)) result.headers.set(name, value);
  return result;
}

/**
 * Ajoute les en-têtes de sécurité à une réponse, ceux du site par défaut. Sans consigne de
 * cache explicite, rien n'est gardé en cache.
 */
export function secured(response: Response, url: URL, security: Readonly<Record<string, string>> = SECURITY_HEADERS): Response {
  return withHeaders(response, {
    ...(response.headers.has("Cache-Control") ? {} : { "Cache-Control": "no-store" }),
    ...security,
    ...(url.protocol === "https:" ? HTTPS_ONLY_HEADERS : {}),
  });
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocal(url: URL): boolean {
  return LOCAL_HOSTS.has(url.hostname);
}

/**
 * En clair, la page et ses scripts pourraient être modifiés en route, et le
 * chiffrement avec : rien n'est servi ni accepté en HTTP, sauf en local. Pour les
 * fichiers servis sans le Worker, c'est l'option « Always Use HTTPS » de la zone.
 */
export function inHttps(url: URL): Response {
  const target = new URL(url);
  target.protocol = "https:";
  target.port = "";
  return Response.redirect(target.toString(), 301);
}

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  gone: 404,
  "not-found": 404,
  "bad-token": 403,
  forbidden: 403,
  unauthorized: 401,
  "invalid-request": 400,
  conflict: 409,
  "too-large": 413,
  "rate-limited": 429,
  "daily-limit": 503,
  unavailable: 503,
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** Secondes jusqu'au prochain minuit UTC, quand le plafond du jour repart de zéro. */
export function secondsToNextUtcDay(now: number): number {
  return Math.ceil((nextUtcDay(now) - now) / 1000);
}

export function errorResponse(error: ErrorCode, extra: Omit<ErrorResponse, "error"> = {}): Response {
  const response = jsonResponse({ error, ...extra } satisfies ErrorResponse, STATUS_BY_CODE[error]);
  // Le compteur par adresse se remet à zéro chaque minute, le plafond du service à minuit UTC.
  if (error === "rate-limited") response.headers.set("Retry-After", "60");
  if (error === "daily-limit") response.headers.set("Retry-After", String(secondsToNextUtcDay(Date.now())));
  return response;
}

export class HttpError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly extra: Omit<ErrorResponse, "error"> = {},
  ) {
    super(code);
  }
}

/** Lit un corps JSON borné. Refuse un autre type de contenu ou un corps trop long. */
export async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get("Content-Type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(type)) throw new HttpError("invalid-request");
  const limit = projectConfig.limits.jsonBodyMaxBytes;
  const declared = Number(request.headers.get("Content-Length") ?? "NaN");
  if (Number.isFinite(declared) && declared > limit) throw new HttpError("too-large");
  if (request.body === null) throw new HttpError("invalid-request");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    // Le corps ne s'arrête en route que si le visiteur s'en va : sa demande est incomplète, le service n'y est pour rien.
    const { done, value } = await reader.read().catch(() => {
      throw new HttpError("invalid-request");
    });
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new HttpError("too-large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    throw new HttpError("invalid-request");
  }
}

export function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
}

/** Un jeton, ou l'empreinte d'un jeton. */
export function tokenField(body: unknown, name: string): string {
  const value = field(body, name);
  if (!isToken(value)) throw new HttpError("invalid-request");
  return value;
}

/** Des octets, écrits en base64url. */
export function binaryField(body: unknown, name: string): Uint8Array {
  const value = field(body, name);
  try {
    if (typeof value === "string") return fromBase64Url(value);
  } catch {
    // Mal écrits : refusés comme s'ils manquaient.
  }
  throw new HttpError("invalid-request");
}

/** Le secret, ou la demande, que vise la requête. */
export function targetId(request: Request): string {
  const id = request.headers.get(SECRET_ID_HEADER);
  if (!isSecretId(id)) throw new HttpError("invalid-request");
  return id;
}

/**
 * Une requête qui modifie quelque chose doit venir de nos propres pages :
 * l'en-tête Origin, que le navigateur pose lui-même, doit être le nôtre.
 */
export function isSameOrigin(request: Request, url: URL): boolean {
  return request.headers.get("Origin") === url.origin;
}
