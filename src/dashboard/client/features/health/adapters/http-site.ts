import { dashboardPaths, type SiteResponse } from "../../../../protocol";
import type { WorkerClient } from "../../../core/http";
import type { SiteAnswer, SiteProbe } from "../ports";

export class HttpSiteProbe implements SiteProbe {
  constructor(private readonly ask: WorkerClient) {}

  /** Le Worker du tableau le demande pour la page : la politique du site lui interdit d'être lu d'ailleurs. */
  probe(): Promise<SiteAnswer> {
    return this.ask<SiteResponse>(dashboardPaths.site);
  }
}
