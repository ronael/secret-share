import { dashboardPaths, type NeutralizeRequest, type NeutralizeResponse } from "../../../../protocol";
import type { WorkerClient } from "../../../core/http";
import type { Erasure, SecretEraser } from "../ports";

export class HttpEraser implements SecretEraser {
  constructor(private readonly ask: WorkerClient) {}

  erase(id: string): Promise<Erasure> {
    return this.ask<NeutralizeResponse>(dashboardPaths.neutralize, { id } satisfies NeutralizeRequest);
  }
}
