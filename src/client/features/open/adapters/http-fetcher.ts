import { ApiError, send, sendJson } from "../../../core/http";
import { apiPaths, type OpenResponse, type StatusResponse } from "../../../../shared/protocol";
import type { SecretFetcher } from "../ports";

export class HttpSecretFetcher implements SecretFetcher {
  async status(id: string): Promise<StatusResponse> {
    const response = await send(apiPaths.status(id), { method: "GET" });
    return (await response.json()) as StatusResponse;
  }

  async open(id: string, token: string): Promise<OpenResponse> {
    const response = await sendJson(apiPaths.open(id), "POST", { token });
    return (await response.json()) as OpenResponse;
  }

  async download(
    id: string,
    downloadToken: string,
    onChunk: (chunk: Uint8Array) => Promise<void>,
    signal?: AbortSignal,
  ): Promise<void> {
    // Le jeton voyage dans un en-tête, jamais dans l'adresse.
    const response = await send(apiPaths.download(id), {
      method: "GET",
      headers: { Authorization: `Bearer ${downloadToken}` },
      signal: signal ?? null,
    });
    if (response.body === null) throw new ApiError("network", response.status);
    const reader = response.body.getReader();
    try {
      for (;;) {
        let result: ReadableStreamReadResult<Uint8Array>;
        try {
          result = await reader.read();
        } catch {
          throw new ApiError("network", 0);
        }
        if (result.done) return;
        await onChunk(result.value);
      }
    } finally {
      reader.releaseLock();
    }
  }
}
