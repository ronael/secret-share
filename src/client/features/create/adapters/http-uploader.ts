import { ApiError, type ApiErrorCode, send, sendJson, sendWithProgress } from "../../../core/http";
import {
  apiPaths,
  type CreatedResponse,
  type NewFileRequest,
  type NewTextRequest,
  type StartedFileResponse,
} from "../../../../shared/protocol";
import type { SecretUploader } from "../ports";

/** Un morceau est renvoyé tel quel (mêmes octets chiffrés) si la connexion a lâché. */
const RETRYABLE: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(["network", "unavailable"]);
/** Le serveur en permet davantage (`limits.sendsPerPart`), pour les renvois que le navigateur fait sans le dire. */
export const PART_ATTEMPTS = 3;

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

export class HttpSecretUploader implements SecretUploader {
  async createText(request: NewTextRequest, signal?: AbortSignal): Promise<CreatedResponse> {
    const response = await sendJson(apiPaths.newText, "POST", request, signal);
    return (await response.json()) as CreatedResponse;
  }

  async startFile(request: NewFileRequest, signal?: AbortSignal): Promise<StartedFileResponse> {
    const response = await sendJson(apiPaths.newFile, "POST", request, signal);
    return (await response.json()) as StartedFileResponse;
  }

  async uploadPart(
    id: string,
    partNumber: number,
    bytes: Uint8Array<ArrayBuffer>,
    signal?: AbortSignal,
    onSent?: (bytes: number) => void,
  ): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await sendWithProgress(
          apiPaths.filePart(id, partNumber),
          { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: bytes, signal },
          (sent) => onSent?.(sent),
        );
        return;
      } catch (error) {
        if (attempt >= PART_ATTEMPTS || !(error instanceof ApiError) || !RETRYABLE.has(error.code)) throw error;
        await delay(1000 * 2 ** (attempt - 1), signal);
      }
    }
  }

  async completeFile(id: string, signal?: AbortSignal): Promise<CreatedResponse> {
    const response = await send(apiPaths.fileComplete(id), { method: "POST", signal: signal ?? null });
    return (await response.json()) as CreatedResponse;
  }
}
