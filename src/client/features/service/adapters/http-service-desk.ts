import { apiPaths, isServiceState, type ServiceResponse, type ServiceState } from "../../../../shared/protocol";
import { ApiError, sendForJson } from "../../../core/http";
import type { ServiceDesk } from "../ports";

/** Un serveur qui n'a rien dit au bout de ce temps ne répond pas. */
const TIMEOUT_MS = 10_000;

export class HttpServiceDesk implements ServiceDesk {
  async state(): Promise<ServiceState> {
    const answer = await sendForJson<Partial<ServiceResponse> | null>(apiPaths.service, { method: "GET", signal: AbortSignal.timeout(TIMEOUT_MS) });
    // Une réponse qu'on ne sait pas lire n'en est pas une : le voyant dira qu'il ne sait pas, plutôt que « tout va bien ».
    if (!isServiceState(answer?.state)) throw new ApiError("network", 0);
    return answer.state;
  }
}
