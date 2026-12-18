import type { CreatedResponse, NewFileRequest, NewTextRequest } from "../../../shared/protocol";

/** Ce dont la création a besoin du serveur. Ne reçoit que des données déjà chiffrées. */
export interface SecretUploader {
  createText(request: NewTextRequest, signal?: AbortSignal): Promise<CreatedResponse>;
  startFile(request: NewFileRequest, signal?: AbortSignal): Promise<void>;
  uploadPart(id: string, partNumber: number, bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<void>;
  completeFile(id: string, signal?: AbortSignal): Promise<CreatedResponse>;
}
