import { type AnswerRequest, type AnswerResponse, apiPaths, type RequestStatusResponse, secretHeader, type WithdrawRequest } from "../../../../shared/protocol";
import { ApiError, postJson, sendForJson } from "../../../core/http";
import type { AnswerDesk } from "../ports";

export class HttpAnswerDesk implements AnswerDesk {
  status(id: string): Promise<RequestStatusResponse> {
    return sendForJson(apiPaths.requestStatus, { method: "GET", headers: secretHeader(id) });
  }

  async answer(id: string, request: AnswerRequest): Promise<AnswerResponse | { state: "taken" }> {
    try {
      return await postJson<AnswerResponse>(apiPaths.requestAnswer, request, { headers: secretHeader(id) });
    } catch (error) {
      if (error instanceof ApiError && error.code === "conflict") return { state: "taken" };
      throw error;
    }
  }

  withdraw(id: string, followToken: string): Promise<unknown> {
    return postJson(apiPaths.withdraw, { followToken } satisfies WithdrawRequest, { headers: secretHeader(id) });
  }
}
