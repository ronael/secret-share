/** Où mène le tableau de bord, hors de chez lui. */
import { projectConfig } from "../../../project/config/index";

export const SITE = `https://${projectConfig.domain}${projectConfig.paths.open}`;
/** Les Workers du compte, celui du site compris : ses journaux sont dans son onglet Observability. */
export const CLOUDFLARE = "https://dash.cloudflare.com/?to=/:account/workers-and-pages";
