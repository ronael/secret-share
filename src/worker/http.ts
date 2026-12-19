import { projectConfig } from "../project/config/index";
import type { ErrorCode, ErrorResponse } from "../shared/protocol";

/**
 * Politique de sécurité de toutes les pages : rien qui ne vienne du domaine,
 * pas de script en ligne, pas d'insertion de HTML par chaîne (Trusted Types),
 * pas d'intégration dans un cadre, aucun formulaire envoyé ailleurs.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join("; ");

const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "camera=()",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  "payment=()",
  "usb=()",
  "browsing-topics=()",
].join(", ");

/** Recopie une réponse (ses en-têtes peuvent être figés) en remplaçant certains en-têtes. */
export function withHeaders(response: Response, replaced: Record<string, string>): Response {
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(replaced)) result.headers.set(name, value);
  return result;
}

/**
 * Ajoute les en-têtes de sécurité à une réponse. Sans consigne de cache
 * explicite, rien n'est gardé en cache.
 */
export function secured(response: Response, url: URL): Response {
  const result = new Response(response.body, response);
  const headers = result.headers;
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  if (url.protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  return result;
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
  const day = 24 * 60 * 60 * 1000;
  return Math.ceil((Math.floor(now / day + 1) * day - now) / 1000);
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
    const { done, value } = await reader.read();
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

/**
 * Une requête qui modifie quelque chose doit venir de nos propres pages :
 * l'en-tête Origin, que le navigateur pose lui-même, doit être le nôtre.
 */
export function isSameOrigin(request: Request, url: URL): boolean {
  return request.headers.get("Origin") === url.origin;
}
