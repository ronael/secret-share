import type { CreatedResponse, NewFileRequest, NewTextRequest, StartedFileResponse } from "../../../shared/protocol";

/** Ce dont la création a besoin du serveur. Ne reçoit que des données déjà chiffrées. */
export interface SecretUploader {
  createText(request: NewTextRequest, signal?: AbortSignal): Promise<CreatedResponse>;
  startFile(request: NewFileRequest, signal?: AbortSignal): Promise<StartedFileResponse>;
  /** `onSent` : octets de ce morceau déjà partis, pour suivre un envoi lent. */
  uploadPart(id: string, partNumber: number, bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal, onSent?: (bytes: number) => void): Promise<void>;
  completeFile(id: string, signal?: AbortSignal): Promise<CreatedResponse>;
}
