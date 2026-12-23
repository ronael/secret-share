import { dashboardPaths, type NeutralizeRequest, type NeutralizeResponse } from "../../../../protocol";
import { askWorker } from "../../../core/http";
import type { Erasure, SecretEraser } from "../ports";

export class HttpEraser implements SecretEraser {
  erase(id: string): Promise<Erasure> {
    return askWorker<NeutralizeResponse>(dashboardPaths.neutralize, { id } satisfies NeutralizeRequest);
  }
}
