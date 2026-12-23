import { ApiError, type ApiErrorCode, networkAnswers, postJson, sendForJson, sendWithProgress } from "../../../core/http";
import {
  apiPaths,
  type CreatedResponse,
  type NewFileRequest,
  type NewTextRequest,
  secretHeader,
  type StartedFileResponse,
} from "../../../../shared/protocol";
import type { SecretUploader, SendEvents } from "../ports";

const RETRYABLE: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(["network", "unavailable", "throttled"]);
/** Le temps que Cloudflare freine une connexion qui a dépassé une règle de débit, sur son offre gratuite. */
const THROTTLED_MS = 10_000;
/** Pour un morceau, le serveur en permet davantage (`limits.sendsPerPart`), pour les renvois que le navigateur fait sans le dire. */
export const SEND_ATTEMPTS = 3;
/** Le temps d'attendre le retour du réseau après une coupure, avant d'abandonner. */
export const NETWORK_WAIT_MS = 60_000;

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** Interroge le réseau, de plus en plus espacé, pendant `NETWORK_WAIT_MS` au plus ; dit s'il répond de nouveau. */
async function networkBack(signal?: AbortSignal): Promise<boolean> {
  const until = Date.now() + NETWORK_WAIT_MS;
  for (let pause = 1000; ; pause = Math.min(pause * 2, 5000)) {
    const left = until - Date.now();
    if (left <= 0) return false;
    await delay(Math.min(pause, left), signal);
    if (await networkAnswers(signal)) return true;
  }
}

/** Attend le moment de renvoyer ; faux si le réseau n'est pas revenu. */
async function waitToRetry(code: ApiErrorCode, tries: number, signal?: AbortSignal, onWaiting?: (waiting: boolean) => void): Promise<boolean> {
  if (code !== "network") {
    // Le réseau passe : il suffit de patienter un peu.
    await delay(code === "throttled" ? THROTTLED_MS : 1000 * 2 ** (tries - 1), signal);
    return true;
  }
  onWaiting?.(true);
  try {
    return await networkBack(signal);
  } finally {
    onWaiting?.(false);
  }
}

/**
 * Si la connexion lâche, recommence une demande que le serveur peut recevoir deux fois sans
 * dommage. Tant que le réseau ne répond pas, rien ne repart : on attend son retour, une minute
 * au plus, et la coupure ne coûte qu'un essai. Le serveur ne compte que les envois qu'il reçoit.
 */
async function withRetries<T>(attempt: () => Promise<T>, signal?: AbortSignal, onWaiting?: (waiting: boolean) => void): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (tries >= SEND_ATTEMPTS || !(error instanceof ApiError) || !RETRYABLE.has(error.code)) throw error;
      if (!(await waitToRetry(error.code, tries, signal, onWaiting))) throw error;
    }
  }
}

export class HttpSecretUploader implements SecretUploader {
  createText(request: NewTextRequest, signal?: AbortSignal): Promise<CreatedResponse> {
    return postJson(apiPaths.newText, request, { signal: signal ?? null });
  }

  startFile(request: NewFileRequest, signal?: AbortSignal): Promise<StartedFileResponse> {
    return postJson(apiPaths.newFile, request, { signal: signal ?? null });
  }

  /** Le morceau repart tel quel : les mêmes octets chiffrés. */
  uploadPart(id: string, partNumber: number, bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal, events: SendEvents = {}): Promise<void> {
    const headers = { ...secretHeader(id), "Content-Type": "application/octet-stream" };
    const upload = { method: "PUT", headers, body: bytes, signal } as const;
    return withRetries(() => sendWithProgress(apiPaths.filePart(partNumber), upload, (sent) => events.onSent?.(sent)), signal, events.onWaiting);
  }

  /** Redemander la fin d'un envoi déjà terminé rend la même réponse : un gros fichier n'est pas à renvoyer pour elle. */
  completeFile(id: string, signal?: AbortSignal, events: SendEvents = {}): Promise<CreatedResponse> {
    const request = { method: "POST", headers: secretHeader(id), signal: signal ?? null };
    return withRetries(() => sendForJson<CreatedResponse>(apiPaths.fileComplete, request), signal, events.onWaiting);
  }
}
