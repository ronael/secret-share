/** Où mène le tableau de bord, hors de chez lui. */
import { projectConfig } from "../../../project/config/index";

export const SITE = `https://${projectConfig.domain}${projectConfig.paths.open}`;
/** Un sous-domaine n'est pas une zone de Cloudflare : la page demande alors laquelle ouvrir. */
const ZONE = projectConfig.domain.split(".").length === 2 ? projectConfig.domain : ":zone";
/** Ce que Cloudflare compte de lui-même : les visites, leurs pays, leurs pages. Le tableau, lui, ne compte que les secrets. */
export const VISITS = `https://dash.cloudflare.com/?to=/:account/${ZONE}/analytics/visitors`;
/** Les Workers du compte, celui du site compris : ses journaux sont dans son onglet Observability. */
export const CLOUDFLARE = "https://dash.cloudflare.com/?to=/:account/workers-and-pages";
