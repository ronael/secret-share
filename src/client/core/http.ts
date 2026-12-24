/**
 * Requêtes vers le Worker, pour les adaptateurs HTTP seulement. Les erreurs
 * deviennent des `ApiError` au code stable ; le texte n'est jamais le contrat.
 */
import { projectConfig } from "../../project/config/index";
import { type ErrorCode, type ErrorResponse, type GoneReason, isGoneReason } from "../../shared/protocol";

/**
 * En plus des codes du Worker : « network », la réponse n'est pas arrivée ; « session-expired »,
 * Cloudflare Access redemande de se connecter ; « blocked », le pare-feu de Cloudflare a refusé
 * la requête ; « throttled », il freine cette connexion quelques secondes ; « quota », Cloudflare
 * refuse d'appeler le Worker, dont les requêtes du jour sont épuisées.
 */
export type ApiErrorCode = ErrorCode | "network" | "session-expired" | "blocked" | "throttled" | "quota";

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
  "line-limit",
  "not-found",
  "unavailable",
]);

/** L'erreur de Cloudflare quand une connexion dépasse une règle de débit, en HTML comme en une ligne. */
const RATE_RULE = /(?:error|code)\D{0,12}1015\b/i;

function codeForStatus(status: number, text: string): ApiErrorCode {
  // Seul Cloudflare Access, qui garde la création réservée, parle de session. Ailleurs, c'est
  // son pare-feu : le site n'a pas de compte.
  if (status === 401 || status === 403) return projectConfig.creation === "private" ? "session-expired" : "blocked";
  if (status === 413) return "too-large";
  // Le Worker répond toujours en JSON : un 429 sans code connu vient de Cloudflare. Seul le
  // numéro écrit dans sa page dit si l'attente est de quelques secondes, ou jusqu'à minuit UTC.
  if (status === 429) return RATE_RULE.test(text) ? "throttled" : "quota";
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
  throw errorFor(response.status, await response.text().catch(() => ""));
}

/** L'erreur d'une réponse refusée, d'après son code et son corps JSON s'il y en a un. */
export function errorFor(status: number, text: string): ApiError {
  let body: Partial<ErrorResponse> = {};
  try {
    body = JSON.parse(text) as Partial<ErrorResponse>;
  } catch {
    // Réponse sans JSON (page d'erreur de Cloudflare, par exemple).
  }
  const code = typeof body.error === "string" && KNOWN_CODES.has(body.error) ? body.error : codeForStatus(status, text);
  return new ApiError(code, status, typeof body.attemptsLeft === "number" ? body.attemptsLeft : null, isGoneReason(body.reason) ? body.reason : null);
}

/**
 * Ce qu'on demande pour savoir si le réseau est revenu : un fichier que Cloudflare sert sans
 * réveiller le Worker, gratuitement. Toute réponse, même une erreur, dit que le réseau passe.
 */
export const NETWORK_PROBE_PATH = "/robots.txt";
/** Une sonde sans réponse au bout de ce temps compte pour un réseau absent. */
const PROBE_TIMEOUT_MS = 5000;

/** Le réseau répond-il ? Rejette seulement si `signal` annule l'attente. */
export async function networkAnswers(signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, PROBE_TIMEOUT_MS);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    await fetch(NETWORK_PROBE_PATH, {
      method: "HEAD",
      cache: "no-store",
      credentials: "same-origin",
      redirect: "manual",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    return true;
  } catch {
    signal?.throwIfAborted();
    return false;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

export interface BinaryUpload {
  method: "PUT" | "POST";
  headers: Record<string, string>;
  body: Uint8Array<ArrayBuffer>;
  signal?: AbortSignal | undefined;
}

/**
 * Envoie un corps binaire en disant où en est l'envoi : fetch ne le dit pas,
 * XMLHttpRequest si. Mêmes erreurs que `send` ; une redirection d'Access, que
 * XMLHttpRequest suit sans le dire, finit en erreur réseau.
 */
export function sendWithProgress(path: string, upload: BinaryUpload, onSent: (bytes: number) => void): Promise<void> {
  const { signal } = upload;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const settle = () => signal?.removeEventListener("abort", abort);
    request.open(upload.method, path);
    for (const [name, value] of Object.entries(upload.headers)) request.setRequestHeader(name, value);
    request.upload.addEventListener("progress", (event) => onSent(event.loaded));
    request.addEventListener("load", () => {
      settle();
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(errorFor(request.status, request.responseText));
    });
    request.addEventListener("error", () => {
      settle();
      reject(new ApiError("network", 0));
    });
    request.addEventListener("abort", () => {
      settle();
      reject(signal?.reason ?? new DOMException("Envoi annulé", "AbortError"));
    });
    signal?.addEventListener("abort", abort, { once: true });
    request.send(upload.body);
  });
}

/** Envoie une requête et lit sa réponse JSON. Coupée en route, la réponse est une erreur réseau comme une autre. */
export async function sendForJson<T>(path: string, init: RequestInit): Promise<T> {
  const response = await send(path, init);
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new ApiError("network", 0);
  }
}

export function postJson<T>(path: string, payload: unknown, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<T> {
  return sendForJson<T>(path, {
    ...init,
    method: "POST",
    headers: { ...init.headers, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
