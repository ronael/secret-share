import {
  apiPaths,
  type CancelResponse,
  type CollectResponse,
  type CreatedResponse,
  type NewRequestRequest,
  type OwnerRequest,
  secretHeader,
  type SpareKeyRequest,
  type SpareKeyResponse,
} from "../../../../shared/protocol";
import { postJson } from "../../../core/http";
import type { RequestKeeper, SpareKeeper } from "../ports";

export class HttpRequestKeeper implements RequestKeeper, SpareKeeper {
  create(request: NewRequestRequest): Promise<CreatedResponse> {
    return postJson(apiPaths.newRequest, request);
  }

  collect(id: string, token: string): Promise<CollectResponse> {
    return postJson(apiPaths.requestCollect, { token } satisfies OwnerRequest, { headers: secretHeader(id) });
  }

  cancel(id: string, token: string): Promise<CancelResponse> {
    return postJson(apiPaths.requestCancel, { token } satisfies OwnerRequest, { headers: secretHeader(id) });
  }

  keepSpareKey(id: string, request: SpareKeyRequest): Promise<SpareKeyResponse> {
    return postJson(apiPaths.requestSpareKey, request, { headers: secretHeader(id) });
  }
}
