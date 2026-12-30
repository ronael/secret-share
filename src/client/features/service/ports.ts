import type { ServiceState } from "../../../shared/protocol";

/** Ce dont le voyant a besoin du serveur. */
export interface ServiceDesk {
  /** Ce que le service peut recevoir en ce moment ; rejette s'il ne répond pas, ou répond autre chose. */
  state(): Promise<ServiceState>;
}
