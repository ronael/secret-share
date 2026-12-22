import { postJson, sendForJson } from "../../../core/http";
import { apiPaths, secretHeader, type StatusResponse, type WithdrawRequest } from "../../../../shared/protocol";
import type { SecretFollower } from "../ports";

export class HttpSecretFollower implements SecretFollower {
  status(id: string): Promise<StatusResponse> {
    return sendForJson(apiPaths.status, { method: "GET", headers: secretHeader(id) });
  }

  withdraw(id: string, followToken: string): Promise<StatusResponse> {
    return postJson(apiPaths.withdraw, { followToken } satisfies WithdrawRequest, { headers: secretHeader(id) });
  }
}
