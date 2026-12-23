import type { GoneReason } from "../../../../shared/protocol";

/** Ce qu'il est advenu d'un secret signalé. */
export interface Erasure {
  /** Effacé à l'instant, sans avoir été ouvert. */
  readonly erased: boolean;
  /** Sinon, pourquoi il n'est plus là ; null si le service n'en a aucune trace. */
  readonly reason: GoneReason | null;
}

export interface SecretEraser {
  /** Efface le secret sans l'ouvrir. L'identifiant suffit : la clé du lien n'est jamais transmise. */
  erase(id: string): Promise<Erasure>;
}
