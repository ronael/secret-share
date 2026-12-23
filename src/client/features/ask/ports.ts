import type { CancelResponse, CollectResponse, CreatedResponse, NewRequestRequest } from "../../../shared/protocol";

/** Ce dont a besoin du serveur qui demande un secret. Il ne reçoit que du chiffré et des empreintes. */
export interface RequestKeeper {
  create(request: NewRequestRequest): Promise<CreatedResponse>;
  /** Où en est la demande, avec sa réponse si elle est là. */
  collect(id: string, token: string): Promise<CollectResponse>;
  /** L'annule, sauf si quelqu'un a déjà répondu. */
  cancel(id: string, token: string): Promise<CancelResponse>;
}
