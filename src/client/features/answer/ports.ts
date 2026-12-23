import type { AnswerRequest, AnswerResponse, RequestStatusResponse } from "../../../shared/protocol";

/** Ce dont a besoin du serveur qui répond à une demande de secret. */
export interface AnswerDesk {
  /** Dit si la demande attend encore, sans rien changer. */
  status(id: string): Promise<RequestStatusResponse>;
  /** Laisse une réponse. « taken » : quelqu'un d'autre a répondu avant. */
  answer(id: string, request: AnswerRequest): Promise<AnswerResponse | { state: "taken" }>;
  /** Efface un secret déposé pour une demande qui n'en veut plus. */
  withdraw(id: string, followToken: string): Promise<unknown>;
}
