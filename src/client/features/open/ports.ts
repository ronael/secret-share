import type { OpenResponse, StatusResponse } from "../../../shared/protocol";

/** Ce dont l'ouverture a besoin du serveur. Ne lui transmet qu'un jeton, jamais une clé. */
export interface SecretFetcher {
  /** Dit si le secret attend encore, sans le consommer. */
  status(id: string): Promise<StatusResponse>;
  open(id: string, token: string): Promise<OpenResponse>;
  /** Transmet le fichier chiffré morceau par morceau, au fil de la réception. */
  download(
    id: string,
    downloadToken: string,
    onChunk: (chunk: Uint8Array) => Promise<void>,
    signal?: AbortSignal,
  ): Promise<void>;
}
