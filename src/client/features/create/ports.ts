import type { CreatedResponse, NewFileRequest, NewTextRequest, StartedFileResponse } from "../../../shared/protocol";

/** Ce que dit un envoi en route. */
export interface SendEvents {
  /** Octets de ce morceau déjà partis, pour suivre un envoi lent. */
  onSent?: ((bytes: number) => void) | undefined;
  /** La connexion a lâché et l'envoi attend son retour (vrai) ; il repart, ou abandonne (faux). */
  onWaiting?: ((waiting: boolean) => void) | undefined;
}

/** Ce dont la création a besoin du serveur. Ne reçoit que des données déjà chiffrées. */
export interface SecretUploader {
  createText(request: NewTextRequest, signal?: AbortSignal): Promise<CreatedResponse>;
  startFile(request: NewFileRequest, signal?: AbortSignal): Promise<StartedFileResponse>;
  uploadPart(id: string, partNumber: number, bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal, events?: SendEvents): Promise<void>;
  completeFile(id: string, signal?: AbortSignal, events?: SendEvents): Promise<CreatedResponse>;
}
