import type { Bytes } from "../../../crypto";
import type { CancelResponse, CollectResponse, CreatedResponse, NewRequestRequest, SpareKeyRequest, SpareKeyResponse } from "../../../shared/protocol";

/** Ce dont a besoin du serveur qui demande un secret. Il ne reçoit que du chiffré et des empreintes. */
export interface RequestKeeper {
  create(request: NewRequestRequest): Promise<CreatedResponse>;
  /** Où en est la demande, avec sa réponse si elle est là. */
  collect(id: string, token: string): Promise<CollectResponse>;
  /** L'annule, sauf si quelqu'un a déjà répondu. */
  cancel(id: string, token: string): Promise<CancelResponse>;
}

/** Ce dont a besoin du serveur qui veut retrouver sa demande sans en garder le lien privé. */
export interface SpareKeeper {
  /** Garde un double chiffré de la clé de ce lien. Il remplace le précédent de la même sorte. */
  keepSpareKey(id: string, request: SpareKeyRequest): Promise<SpareKeyResponse>;
}

/** Là où la personne garde ses passkeys : son appareil, ou son gestionnaire de mots de passe. */
export interface PasskeyMaker {
  /** Ce navigateur sait s'en servir. */
  readonly available: boolean;
  /**
   * La valeur d'une passkey de ce site : celle dont la personne s'est déjà servie dans ce
   * navigateur, sinon une neuve. Échoue en `PasskeyError`.
   */
  own(): Promise<Bytes>;
}
