import { ApiError } from "../../client/core/http";
import type { SendEvents } from "../../client/features/create/ports";
import { projectConfig } from "../../project/config/index";
import { isValidFileCiphertextSize } from "../../shared/layout";
import {
  apiPaths,
  type CreatedResponse,
  type NewFileRequest,
  type NewTextRequest,
  type OpenRequest,
  type OpenResponse,
  type ReceivedRequest,
  type ReceivedResponse,
  secretHeader,
  type StartedFileResponse,
  type StatusResponse,
  type WithdrawRequest,
} from "../../shared/protocol";
import { receiveWindowSeconds } from "../../shared/receive-window";
import type { SecretServer } from "../ports";
import { type Demand, type Http, json, networkError, type Patience, SENDING } from "./http";

/** Un secret ouvert se redemande tant que le serveur veut bien le redonner. */
function receiving(seconds: number): Patience {
  const end = Date.now() + seconds * 1000;
  return { sends: Number.POSITIVE_INFINITY, until: () => end };
}

/**
 * Les secrets d'une instance : les mêmes demandes que les adaptateurs du navigateur
 * (src/client/features, dossiers adapters).
 *
 * Il insiste plus que le navigateur là où renoncer perdrait un secret : personne ne peut ici
 * cliquer sur « Réessayer », et le jeton de lecture disparaît avec le programme.
 */
export class HttpSecretServer implements SecretServer {
  constructor(private readonly http: Http) {}

  createText(request: NewTextRequest): Promise<CreatedResponse> {
    return this.http.askJson(json(apiPaths.newText, request));
  }

  startFile(request: NewFileRequest): Promise<StartedFileResponse> {
    return this.http.askJson(json(apiPaths.newFile, request));
  }

  async uploadPart(id: string, partNumber: number, bytes: Uint8Array, _signal?: AbortSignal, { onSent }: SendEvents = {}): Promise<void> {
    const headers = { ...secretHeader(id), "Content-Type": "application/octet-stream" };
    const part: Demand = { method: "PUT", path: apiPaths.filePart(partNumber), headers, body: bytes, onSent };
    await this.http.insist(SENDING, () => this.http.askText(part));
  }

  completeFile(id: string): Promise<CreatedResponse> {
    return this.http.insist(SENDING, () => this.http.askJson({ method: "POST", path: apiPaths.fileComplete, headers: secretHeader(id) }));
  }

  status(id: string): Promise<StatusResponse> {
    return this.http.askJson({ method: "GET", path: apiPaths.status, headers: secretHeader(id) });
  }

  /** La réponse perdue, le secret reste ouvert à ce seul programme, qui redemande avec le même jeton de lecture. */
  open(id: string, token: string, readerToken: string): Promise<OpenResponse> {
    const demand = json(apiPaths.open, { token, readerToken } satisfies OpenRequest, secretHeader(id));
    return this.http.insist(receiving(projectConfig.limits.receiveWindowSeconds), () => this.http.askJson(demand));
  }

  /** Coupé en route, le téléchargement repart du début ; `onChunk` ne reçoit que la suite. */
  async download(id: string, readerToken: string, size: number, onChunk: (chunk: Uint8Array) => Promise<void>): Promise<void> {
    // Le serveur annonce cette taille : piégé, il en donnerait une sans fin.
    if (!isValidFileCiphertextSize(size)) throw new ApiError("too-large", 200);
    const headers = { ...secretHeader(id), Authorization: `Bearer ${readerToken}` };
    let delivered = 0;
    await this.http.insist({ ...receiving(receiveWindowSeconds(size)), opened: true }, async () => {
      let position = 0;
      for await (const chunk of await this.http.askFile({ method: "GET", path: apiPaths.download, headers }, size)) {
        const fresh = chunk.subarray(Math.max(delivered - position, 0));
        position += chunk.length;
        if (fresh.length === 0) continue;
        delivered += fresh.length;
        await onChunk(fresh);
      }
      // Un intermédiaire peut couper net, sans erreur.
      if (position < size) throw networkError();
    });
  }

  async received(id: string, readerToken: string): Promise<boolean> {
    const demand = json(apiPaths.received, { readerToken } satisfies ReceivedRequest, secretHeader(id));
    return (await this.http.askJson<ReceivedResponse>(demand)).erased;
  }

  withdraw(id: string, followToken: string): Promise<StatusResponse> {
    return this.http.askJson(json(apiPaths.withdraw, { followToken } satisfies WithdrawRequest, secretHeader(id)));
  }
}
