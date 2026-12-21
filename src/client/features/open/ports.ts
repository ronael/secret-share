import type { OpenResponse, StatusResponse } from "../../../shared/protocol";

/** Ce dont l'ouverture a besoin du serveur. Ne lui transmet que des jetons, jamais une clé. */
export interface SecretFetcher {
  /** Dit si le secret attend encore, sans le consommer. */
  status(id: string): Promise<StatusResponse>;
  /** `readerToken`, tiré par cette page, lui permet de recommencer si la réponse se perd. */
  open(id: string, token: string, readerToken: string): Promise<OpenResponse>;
  /** Transmet le fichier chiffré morceau par morceau, au fil de la réception ; échoue s'il n'arrive pas en entier. */
  download(id: string, readerToken: string, size: number, onChunk: (chunk: Uint8Array) => Promise<void>): Promise<void>;
  /** Tout est reçu et déchiffré. Vrai si le serveur confirme avoir effacé le contenu. */
  received(id: string, readerToken: string): Promise<boolean>;
}
