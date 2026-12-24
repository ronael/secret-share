import {
  type AnswerRequest,
  type AnswerResponse,
  apiPaths,
  type OwnerRequest,
  type RequestStatusResponse,
  secretHeader,
  type UnlockResponse,
  type WithdrawRequest,
} from "../../../../shared/protocol";
import { ApiError, postJson, sendForJson } from "../../../core/http";
import type { AnswerDesk, SpareUnlocker } from "../ports";

export class HttpAnswerDesk implements AnswerDesk, SpareUnlocker {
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

  async unlock(id: string, token: string): Promise<UnlockResponse | { state: "wrong"; attemptsLeft: number }> {
    try {
      return await postJson<UnlockResponse>(apiPaths.requestUnlock, { token } satisfies OwnerRequest, { headers: secretHeader(id) });
    } catch (error) {
      if (error instanceof ApiError && error.code === "bad-token") return { state: "wrong", attemptsLeft: error.attemptsLeft ?? 0 };
      throw error;
    }
  }
}
