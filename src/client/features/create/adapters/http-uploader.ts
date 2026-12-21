import { ApiError, type ApiErrorCode, postJson, sendForJson, sendWithProgress } from "../../../core/http";
import {
  apiPaths,
  type CreatedResponse,
  type NewFileRequest,
  type NewTextRequest,
  secretHeader,
  type StartedFileResponse,
} from "../../../../shared/protocol";
import type { SecretUploader } from "../ports";

const RETRYABLE: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(["network", "unavailable"]);
/** Pour un morceau, le serveur en permet davantage (`limits.sendsPerPart`), pour les renvois que le navigateur fait sans le dire. */
export const SEND_ATTEMPTS = 3;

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

/** Si la connexion lâche, recommence une demande que le serveur peut recevoir deux fois sans dommage. */
async function withRetries<T>(attempt: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (tries >= SEND_ATTEMPTS || !(error instanceof ApiError) || !RETRYABLE.has(error.code)) throw error;
      await delay(1000 * 2 ** (tries - 1), signal);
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
  uploadPart(
    id: string,
    partNumber: number,
    bytes: Uint8Array<ArrayBuffer>,
    signal?: AbortSignal,
    onSent?: (bytes: number) => void,
  ): Promise<void> {
    const headers = { ...secretHeader(id), "Content-Type": "application/octet-stream" };
    const upload = { method: "PUT", headers, body: bytes, signal } as const;
    return withRetries(() => sendWithProgress(apiPaths.filePart(partNumber), upload, (sent) => onSent?.(sent)), signal);
  }

  /** Redemander la fin d'un envoi déjà terminé rend la même réponse : un gros fichier n'est pas à renvoyer pour elle. */
  completeFile(id: string, signal?: AbortSignal): Promise<CreatedResponse> {
    const request = { method: "POST", headers: secretHeader(id), signal: signal ?? null };
    return withRetries(() => sendForJson<CreatedResponse>(apiPaths.fileComplete, request), signal);
  }
}
