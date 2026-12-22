import type { StatusResponse } from "../../../shared/protocol";

/** Ce dont le suivi a besoin du serveur. */
export interface SecretFollower {
  /** Dit où en est le secret, sans rien changer. */
  status(id: string): Promise<StatusResponse>;
  /** Efface le secret s'il attend encore, et dit ce qu'il est devenu. */
  withdraw(id: string, followToken: string): Promise<StatusResponse>;
}
