/**
 * Les en-têtes de chaque réponse du tableau de bord : ceux du site, plus le droit d'interroger
 * GitHub. Son Worker les pose sur les siennes, et dist/dashboard/_headers (scripts/build.mjs) sur
 * tout ce que Cloudflare sert sans lui. Node lit ce fichier tel quel : l'extension des imports lui
 * est nécessaire.
 */
import { contentSecurityPolicy, SECURITY_HEADERS } from "../shared/security-headers.ts";
import { GITHUB_API } from "./protocol.ts";

export const DASHBOARD_HEADERS: Readonly<Record<string, string>> = { ...SECURITY_HEADERS, "Content-Security-Policy": contentSecurityPolicy([GITHUB_API]) };
