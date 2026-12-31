import { ApiError, postJson, send, sendForJson } from "../../../core/http";
import {
  apiPaths,
  isEncryptedFile,
  type OpenRequest,
  type OpenResponse,
  type ReceivedRequest,
  type ReceivedResponse,
  secretHeader,
  type StatusResponse,
} from "../../../../shared/protocol";
import type { SecretFetcher } from "../ports";

export class HttpSecretFetcher implements SecretFetcher {
  status(id: string): Promise<StatusResponse> {
    return sendForJson(apiPaths.status, { method: "GET", headers: secretHeader(id) });
  }

  open(id: string, token: string, readerToken: string): Promise<OpenResponse> {
    return postJson(apiPaths.open, { token, readerToken } satisfies OpenRequest, { headers: secretHeader(id) });
  }

  async received(id: string, readerToken: string): Promise<boolean> {
    // `keepalive` : la demande part même si la page se ferme aussitôt.
    const request = { readerToken } satisfies ReceivedRequest;
    const { erased } = await postJson<ReceivedResponse>(apiPaths.received, request, { headers: secretHeader(id), keepalive: true });
    return erased;
  }

  async download(id: string, readerToken: string, size: number, onChunk: (chunk: Uint8Array) => Promise<void>): Promise<void> {
    const response = await send(apiPaths.download, {
      method: "GET",
      headers: { ...secretHeader(id), Authorization: `Bearer ${readerToken}` },
    });
    // La page de connexion d'un Wi-Fi, ou d'un filtre : le fichier, lui, attend toujours sur le serveur.
    if (response.body === null || !isEncryptedFile(response.headers.get("Content-Type"))) throw new ApiError("network", response.status);
    const reader = response.body.getReader();
    let received = 0;
    try {
      for (;;) {
        let result: ReadableStreamReadResult<Uint8Array>;
        try {
          result = await reader.read();
        } catch {
          throw new ApiError("network", 0);
        }
        if (result.done) break;
        received += result.value.byteLength;
        await onChunk(result.value);
      }
    } catch (error) {
      // Rien ne lira la suite : inutile de la faire venir.
      void reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      reader.releaseLock();
    }
    // Un intermédiaire peut couper net, sans erreur. Le fichier n'est pas abîmé : il est à reprendre.
    if (received < size) throw new ApiError("network", 0);
  }
}
