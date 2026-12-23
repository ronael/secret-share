import { ApiError } from "../../client/core/http";
import {
  type AnswerRequest,
  type AnswerResponse,
  apiPaths,
  type CancelResponse,
  type CollectResponse,
  type CreatedResponse,
  type NewRequestRequest,
  type OwnerRequest,
  type RequestStatusResponse,
  secretHeader,
  type WithdrawRequest,
} from "../../shared/protocol";
import type { RequestServer } from "../ports";
import { type Http, json, SENDING } from "./http";

/** Les demandes de secret d'une instance : les mêmes demandes que les adaptateurs du navigateur. */
export class HttpRequestServer implements RequestServer {
  constructor(private readonly http: Http) {}

  create(request: NewRequestRequest): Promise<CreatedResponse> {
    return this.http.askJson(json(apiPaths.newRequest, request));
  }

  status(id: string): Promise<RequestStatusResponse> {
    return this.http.askJson({ method: "GET", path: apiPaths.requestStatus, headers: secretHeader(id) });
  }

  /** Le serveur reconnaît une réponse qu'il a déjà : la renvoyer, si la sienne s'est perdue, est sans risque. */
  async answer(id: string, request: AnswerRequest): Promise<AnswerResponse | { state: "taken" }> {
    const demand = json(apiPaths.requestAnswer, request, secretHeader(id));
    try {
      return await this.http.insist(SENDING, () => this.http.askJson<AnswerResponse>(demand));
    } catch (error) {
      if (error instanceof ApiError && error.code === "conflict") return { state: "taken" };
      throw error;
    }
  }

  collect(id: string, token: string): Promise<CollectResponse> {
    return this.http.askJson(json(apiPaths.requestCollect, { token } satisfies OwnerRequest, secretHeader(id)));
  }

  cancel(id: string, token: string): Promise<CancelResponse> {
    return this.http.askJson(json(apiPaths.requestCancel, { token } satisfies OwnerRequest, secretHeader(id)));
  }

  withdraw(id: string, followToken: string): Promise<unknown> {
    return this.http.askJson(json(apiPaths.withdraw, { followToken } satisfies WithdrawRequest, secretHeader(id)));
  }
}
