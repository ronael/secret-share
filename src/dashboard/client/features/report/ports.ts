import type { GoneReason, RequestGoneReason } from "../../../../shared/protocol";

/** Ce que désigne un lien signalé : un secret, ou la demande de quelqu'un qui en attend un. */
export interface Reported {
  readonly kind: "secret" | "request";
  readonly id: string;
}

/** Ce qu'il en est advenu. */
export interface Erasure {
  /** Effacé à l'instant, sans avoir été ouvert. */
  readonly erased: boolean;
  /** Sinon, pourquoi il n'est plus là ; null si le service n'en a aucune trace. */
  readonly reason: GoneReason | RequestGoneReason | null;
}

export interface SecretEraser {
  /** Efface le secret, ou la demande, sans rien ouvrir. L'identifiant suffit : la clé du lien n'est jamais transmise. */
  erase(id: string): Promise<Erasure>;
}
