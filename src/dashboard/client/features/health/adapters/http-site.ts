import { dashboardPaths, type SiteResponse } from "../../../../protocol";
import { askWorker } from "../../../core/http";
import type { SiteAnswer, SiteProbe } from "../ports";

export class HttpSiteProbe implements SiteProbe {
  /** Le Worker du tableau le demande pour la page : la politique du site lui interdit d'être lu d'ailleurs. */
  probe(): Promise<SiteAnswer> {
    return askWorker<SiteResponse>(dashboardPaths.site);
  }
}
