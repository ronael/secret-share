/**
 * Requêtes vers le Worker, pour les adaptateurs HTTP seulement. Les erreurs
 * deviennent des `ApiError` au code stable ; le texte n'est jamais le contrat.
 */
import { type ErrorCode, type ErrorResponse, type GoneReason, isGoneReason } from "../../shared/protocol";

export type ApiErrorCode = ErrorCode | "network" | "session-expired";

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number,
    readonly attemptsLeft: number | null = null,
    /** Avec « gone » : pourquoi le secret n'est plus là, si le serveur le sait. */
    readonly reason: GoneReason | null = null,
  ) {
    super(code);
    this.name = "ApiError";
  }
}

const KNOWN_CODES: ReadonlySet<string> = new Set<ErrorCode>([
  "gone",
  "bad-token",
  "invalid-request",
  "unauthorized",
  "forbidden",
  "conflict",
  "too-large",
  "rate-limited",
  "daily-limit",
  "not-found",
  "unavailable",
]);

function codeForStatus(status: number): ApiErrorCode {
  if (status === 401 || status === 403) return "session-expired";
  if (status === 413) return "too-large";
  if (status === 429) return "rate-limited";
  if (status >= 500) return "unavailable";
  return "invalid-request";
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export async function send(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      // Une redirection ne peut venir que de Cloudflare Access : la session a expiré.
      redirect: "manual",
      referrerPolicy: "no-referrer",
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new ApiError("network", 0);
  }
  if (response.type === "opaqueredirect") throw new ApiError("session-expired", 0);
  if (response.ok) return response;

  let body: Partial<ErrorResponse> = {};
  try {
    body = (await response.json()) as Partial<ErrorResponse>;
  } catch {
    // Réponse sans JSON (page d'erreur de Cloudflare, par exemple).
  }
  const code = typeof body.error === "string" && KNOWN_CODES.has(body.error) ? body.error : codeForStatus(response.status);
  throw new ApiError(
    code,
    response.status,
    typeof body.attemptsLeft === "number" ? body.attemptsLeft : null,
    isGoneReason(body.reason) ? body.reason : null,
  );
}

export async function sendJson(path: string, method: string, payload: unknown, signal?: AbortSignal): Promise<Response> {
  return send(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: signal ?? null,
  });
}
